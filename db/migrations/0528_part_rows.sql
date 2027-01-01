-- PARTS-2 (docs/execution/packets/PARTS-2-design.md): a part for one own company, or
-- for one item in it, from a day on and with an ending. Two tables and a mark, only
-- added to, the newest row counts. No part has a width yet, so nothing stands in either
-- and nobody notices anything, except the settings of 0306 and 0514, which are carried over.
--
-- `part_things`: what a part consists of, and whether it is of the whole customer
-- (`design`), of a company, or of an item in a company. Written by the switch of a
-- go-live out of the release itself.
-- `part_rows`: which company, or item in it, has the part. No row: it has not.
--
-- WHO WRITES A ROW, three doors and no fourth:
-- 1. a go-live, in the transaction of the switch, for the companies that the approved
--    change names (`part_go_live`); it takes no company from its caller;
-- 2. the owner's seat, a person (`part_row_add`);
-- 3. the making of a thing, in the very write (`part_thing_made`).
-- `stock_part_set` (0306) stands behind the owner's seat as before.
-- No login may read or write the tables but by the functions. No role or permission.
CREATE TABLE platform.part_things (
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  part text NOT NULL CHECK (char_length(part) BETWEEN 5 AND 180),
  -- design: of the whole customer again, and the release itself says what is there.
  width text NOT NULL CHECK (width IN ('design','company','item')),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  -- IDs of the release: its acts, those of them that end something, its reads, pages and conditions.
  acts text[] NOT NULL, finishes text[] NOT NULL CHECK (finishes<@acts),
  reads text[] NOT NULL, pages text[] NOT NULL, stops text[] NOT NULL,
  -- As the design holds them (PARTS-1): a field or a link, its type, and what fills it.
  boxes jsonb NOT NULL CHECK (jsonb_typeof(boxes)='array'
    AND NOT jsonb_path_exists(boxes,'$[*] ? (!exists(@.fieldId) && !exists(@.relationId))')),
  -- The source that lists what of it is open.
  open text,
  -- For a part of an item: which question it answers, and with what.
  question text, answer text,
  release_id uuid NOT NULL, written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((question IS NULL)=(answer IS NULL)), CHECK (question IS NULL OR width<>'company'), CHECK (answer<>'none'),
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
CREATE INDEX part_things_newest ON platform.part_things(tenant_id,environment_id,part,change_no DESC);
CREATE TABLE platform.part_rows (
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  part text NOT NULL CHECK (char_length(part) BETWEEN 5 AND 180), thing_id uuid,
  -- chosen: it waits for its first act. ending: for ever; nobody writes "ended".
  state text NOT NULL CHECK (state IN ('chosen','begun','ending')),
  -- -infinity: from the beginning.
  from_day date NOT NULL,
  question text, answer text,
  -- Which door wrote it, and whose yes it was.
  door text NOT NULL CHECK (door IN ('goLive','owner','thing','carried')),
  principal_id uuid NOT NULL,
  -- The moment from which it counts: never before what had moved by then.
  changed_at timestamptz NOT NULL,
  CHECK ((question IS NULL)=(answer IS NULL)), CHECK (question IS NULL OR thing_id IS NOT NULL),
  CHECK (thing_id IS NULL OR state<>'chosen'),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX part_rows_newest ON platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,change_no DESC);
CREATE INDEX part_rows_answers ON platform.part_rows(tenant_id,environment_id,company_id,question,thing_id,change_no DESC) WHERE question IS NOT NULL;
-- The mark that what stood before the rows was carried over for one question, for one
-- customer: written with those rows, in one transaction, by the switch that carries
-- them (0244: slice 4). Until then no row does not mean "none".
CREATE TABLE platform.part_carried (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, question text NOT NULL,
  release_id uuid NOT NULL, carried_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,question),
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);

CREATE FUNCTION north_star_internal.part_row_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'part.kept' USING ERRCODE='55000'; END $$;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['part_things','part_rows','part_carried'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.part_row_kept()',one); END LOOP; END $$;

-- 0306, carried over: every change it holds, in its order, with its person and its
-- moment, so what is on now is on and who switched it off is still known.
CREATE FUNCTION north_star_internal.stock_part_id(named text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE named WHEN 'lotExpiry' THEN 'northstar.stock:part.expiry' WHEN 'pickList' THEN 'northstar.stock:part.pick_list' END
$$;
INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
  SELECT s.tenant_id,s.environment_id,s.company_id,
      CASE WHEN s.part='correctionReason' THEN 'northstar.stock:part.correction_reason'
        ELSE north_star_internal.stock_part_id(s.part) END,s.item_id,
      CASE WHEN s.turned_on THEN 'begun' ELSE 'ending' END,(s.changed_at AT TIME ZONE 'UTC')::date,'carried',s.principal_id,s.changed_at
    FROM platform.stock_part_switches s ORDER BY s.change_no;
-- Whoever says yes is a person (0245, 0469). An item is made by a file or an app too, as today.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.part_rows
  FOR EACH ROW WHEN (NEW.door IS DISTINCT FROM 'thing') EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

CREATE OR REPLACE FUNCTION platform.stock_parts_on(c uuid) RETURNS TABLE(part text,item_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.named,s.thing_id FROM (SELECT DISTINCT ON (n.named,x.thing_id) n.named,x.thing_id,x.state
      FROM (VALUES ('lotExpiry'),('pickList')) n(named) JOIN platform.part_rows x ON x.part=north_star_internal.stock_part_id(n.named)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND (n.named='lotExpiry')=(x.thing_id IS NOT NULL)
      ORDER BY n.named,x.thing_id,x.change_no DESC) s
    WHERE s.state='begun' AND north_star_internal.stock_part_open(s.named)
$$;
CREATE OR REPLACE FUNCTION platform.stock_parts_shown() RETURNS TABLE(lot_expiry boolean,pick_list boolean,owner boolean,added jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_part_open('lotExpiry'),north_star_internal.stock_part_open('pickList'),platform.stock_tracking_owner(),
    coalesce((SELECT jsonb_agg(jsonb_build_object('company',c.company_id,'part',p.part,'item',p.item_id) ORDER BY c.company_id,p.part,p.item_id)
      FROM (SELECT DISTINCT x.company_id FROM platform.part_rows x WHERE (x.tenant_id,x.environment_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND x.part IN (north_star_internal.stock_part_id('lotExpiry'),north_star_internal.stock_part_id('pickList'))) c
      CROSS JOIN LATERAL platform.stock_parts_on(c.company_id) p WHERE north_star_internal.stock_part_person(c.company_id) IS NOT NULL),'[]')
$$;
CREATE OR REPLACE FUNCTION platform.stock_part_set(c uuid,named text,item uuid,turn_on boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE at timestamptz:=clock_timestamp(); BEGIN
  IF NOT north_star_internal.stock_part_open(named) THEN RAISE EXCEPTION 'stockLot.notOpen'; END IF;
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockLot.ownerOnly'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'stockLot.companyUnknown'; END IF;
  IF EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE p.part=named AND p.item_id IS NOT DISTINCT FROM item)=turn_on THEN RETURN; END IF;
  -- 0306 held these two with a check of its table.
  IF north_star_internal.stock_part_id(named) IS NULL OR (named='lotExpiry')<>(item IS NOT NULL) OR turn_on IS NULL THEN
    RAISE EXCEPTION 'stockLot.partInvalid' USING ERRCODE='23514'; END IF;
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,north_star_internal.stock_part_id(named),item,
      CASE WHEN turn_on THEN 'begun' ELSE 'ending' END,(at AT TIME ZONE 'UTC')::date,'owner',
      nullif(current_setting('north_star.principal_id',true),'')::uuid,at); END $$;
-- The answer about a reason stays on the posting configuration. Only its
-- history moved. Keep changes behind the owner check and the posting lock of
-- stock_reason_set. The generic stock_part_set must never write this history.
-- What the settings page shows: each company the reader works in that keeps stock, whether it asks, and for the owner who
-- changed it and when, newest first.
CREATE OR REPLACE FUNCTION platform.stock_reasons_shown() RETURNS TABLE(company uuid, asks boolean, changes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.legal_entity_id, c.adjustment_reason_requirement='codeAndNarrative',
    CASE WHEN platform.stock_tracking_owner() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('asks',h.turned_on,'by',h.name,'at',h.changed_at) ORDER BY h.change_no DESC)
      FROM (SELECT s.state='begun' AS turned_on,s.changed_at,s.change_no,a.display_name AS name FROM platform.part_rows s
          LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(s.tenant_id,s.environment_id,s.principal_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.part)=(c.tenant_id,c.environment_id,c.legal_entity_id,'northstar.stock:part.correction_reason') AND s.thing_id IS NULL
        ORDER BY s.change_no DESC LIMIT 20) h),'[]') END
    FROM platform.inventory_posting_configurations c
    WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (platform.stock_tracking_owner() OR north_star_internal.stock_part_person(c.legal_entity_id) IS NOT NULL)
$$;

-- The one governed write: true when it changed something. It takes the row of the live version alone, as a go-live does. A
-- posting shares that row before it reads this setting, and until it ends (0111), so none is posted half under the one
-- answer and half under the other. It waits two seconds for whoever is saving and then gives up; others wait for its moment.
-- updated_at stays: it says when a company began, and the oldest one is the first.
CREATE OR REPLACE FUNCTION platform.stock_reason_set(c uuid, ask boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='2s' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  at timestamptz; wanted text:=CASE WHEN ask THEN 'codeAndNarrative' ELSE 'codeOnly' END; BEGIN
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockReason.ownerOnly' USING ERRCODE='42501'; END IF;
  IF ask IS NULL OR north_star_internal.tax_company_live(c,false) IS NOT TRUE THEN RAISE EXCEPTION 'stockReason.companyUnknown'; END IF;
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR UPDATE;
  UPDATE platform.inventory_posting_configurations p SET adjustment_reason_requirement=wanted,revision=p.revision+1
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND p.legal_entity_id=c AND p.adjustment_reason_requirement<>wanted;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT FROM platform.inventory_posting_configurations p WHERE (p.tenant_id,p.environment_id,p.legal_entity_id)=(t,e,c))
      THEN RAISE EXCEPTION 'stockReason.noStock'; END IF;
    RETURN false; END IF;
  at:=clock_timestamp();
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
    VALUES(t,e,c,'northstar.stock:part.correction_reason',NULL,
      CASE WHEN ask THEN 'begun' ELSE 'ending' END,(at AT TIME ZONE 'UTC')::date,'owner',
      nullif(current_setting('north_star.principal_id',true),'')::uuid,at);
  RETURN true; END $$;

DROP TABLE platform.stock_part_switches;
-- Its answer for the day a record is erased (0486) goes to the table that took it in.
WITH columns AS (UPDATE north_star_internal.erasing_columns SET table_name='part_rows' WHERE (schema_name,table_name)=('platform','stock_part_switches'))
  UPDATE north_star_internal.erasing_tables SET table_name='part_rows' WHERE (schema_name,table_name)=('platform','stock_part_switches');
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer)
  SELECT 'platform','part_rows',c,'none' FROM unnest(ARRAY['answer','door','from_day','question','state']) c;
SELECT north_star_internal.erasing_answer('part_carried',NULL,false,'a setting of the company or of the installation','','','','question');
SELECT north_star_internal.erasing_answer('part_things',NULL,false,'a design, a release or how it is stored','','','',
  'acts answer boxes finishes label open pages part question reads stops width');

-- THE LOCK. Every fresh write shares the row of the live version to its end (0111).
-- Whoever begins or ends a part of a company takes that row alone, and CHANGES it: a
-- transaction with an older picture (REPEATABLE READ) that looked before then fails
-- when it wants to share the row, and is done again. The number says nothing else.
ALTER TABLE platform.active_release_pointers ADD COLUMN parts_change bigint NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION platform.guard_active_release_pointer_swap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$ BEGIN
  -- PARTS-2: a part began or ended; nothing of the release moved.
  IF NEW.parts_change = OLD.parts_change + 1
    AND (to_jsonb(NEW) - 'parts_change') = (to_jsonb(OLD) - 'parts_change')
  THEN RETURN NEW; END IF;
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.environment_id IS DISTINCT FROM OLD.environment_id
    OR NEW.pointer_id IS DISTINCT FROM OLD.pointer_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.parts_change IS DISTINCT FROM OLD.parts_change
    OR NEW.release_id IS NULL
    OR NEW.release_id IS NOT DISTINCT FROM OLD.release_id
    OR NEW.fence IS DISTINCT FROM OLD.fence + 1
  THEN
    RAISE EXCEPTION 'active release pointer updates require one exact release swap and fence + 1'
      USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW; END $$;

-- The owner's seat, and a person in it.
CREATE FUNCTION north_star_internal.part_owner() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.stock_tracking_owner() AND NOT north_star_internal.is_not_a_person(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
$$;
-- Alone with the live version, at most two seconds of waiting. Whoever has to count
-- first takes it, counts, and then adds the row in the same transaction. After it only
-- the row that is added is locked, and requests for a yes, as a go-live locks them.
CREATE FUNCTION platform.part_alone() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE before text:=current_setting('lock_timeout'); BEGIN
  IF NOT north_star_internal.part_owner() THEN RAISE EXCEPTION 'part.denied' USING ERRCODE='42501'; END IF;
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'part.requiresReadCommitted'; END IF;
  PERFORM set_config('lock_timeout','2000ms',true); BEGIN
    UPDATE platform.active_release_pointers p SET parts_change=p.parts_change+1
      WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND p.release_id IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'part.notLive'; END IF;
  EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'part.busy'; END;
  PERFORM set_config('lock_timeout',before,true); END $$;

-- WHO ASKS. The logins of the application, for the customer of their trusted request. The
-- login that answers an outside program (0469) only while a call of it is live, and then
-- for the company of that call alone (`only_in`); without one it is told nothing at all.
CREATE FUNCTION north_star_internal.part_scope() RETURNS TABLE(t uuid,e uuid,only_in uuid)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),NULL::uuid WHERE session_user<>'north_star_program'
  UNION ALL SELECT s.tenant_id,s.environment_id,s.company_id FROM north_star_internal.program_scope() s WHERE session_user='north_star_program'
$$;
-- What a part consists of now: the newest word of each.
CREATE FUNCTION north_star_internal.part_things_now(t uuid,e uuid) RETURNS SETOF platform.part_things
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT DISTINCT ON (x.part) x.* FROM platform.part_things x WHERE (x.tenant_id,x.environment_id)=(t,e) ORDER BY x.part,x.change_no DESC
$$;
-- Of which parts are these acts, reads, pages, boxes and conditions? One question for
-- a whole request. Only parts that a company or an item can have by itself are told:
-- of every other the release says what is there. A box may be of two parts: two rows.
CREATE FUNCTION platform.parts_of(things text[])
RETURNS TABLE(thing text,sort text,part text,label text,width text,finishes boolean,box jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.id,v.sort,n.part,n.label,n.width,v.sort='act' AND v.id=ANY(n.finishes),v.box
    FROM north_star_internal.part_scope() a CROSS JOIN LATERAL north_star_internal.part_things_now(a.t,a.e) n
    CROSS JOIN LATERAL (SELECT 'act',o,NULL::jsonb FROM unnest(n.acts) o UNION ALL SELECT 'read',r,NULL FROM unnest(n.reads) r
      UNION ALL SELECT 'page',g,NULL FROM unnest(n.pages) g UNION ALL SELECT 'stop',s,NULL FROM unnest(n.stops) s
      UNION ALL SELECT 'box',coalesce(b->>'fieldId',b->>'relationId'),b FROM jsonb_array_elements(n.boxes) b) v(sort,id,box)
    WHERE n.width<>'design' AND v.id=ANY(things) ORDER BY v.id,n.part
$$;

-- THE ONE QUESTION. One row for each company and part that is asked. `there` for a
-- part of the whole customer; `away` for one that nobody knows. `seen` is the number
-- of the newest change of that company and part: a press that was read before compares it.
-- `chosen`: away, and it waits for its first act. A company that this login may not ask
-- about is not in the answer, and a gap in the answer is never "there" (part-rows.ts).
CREATE FUNCTION platform.part_state(companies uuid[],parts text[],thing uuid)
RETURNS TABLE(company uuid,part text,state text,seen bigint,chosen boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.id,p.id,CASE WHEN w.width='design' OR n.state='begun' THEN 'there' WHEN n.state='ending' THEN 'ending' ELSE 'away' END,
      coalesce(n.change_no,0),coalesce(w.width<>'design' AND n.state='chosen',false)
    FROM north_star_internal.part_scope() a JOIN (SELECT DISTINCT x AS id FROM unnest(companies) x) c ON c.id=coalesce(a.only_in,c.id)
    CROSS JOIN (SELECT DISTINCT x AS id FROM unnest(parts) x) p
    LEFT JOIN LATERAL (SELECT x.width FROM platform.part_things x WHERE (x.tenant_id,x.environment_id,x.part)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),p.id) ORDER BY x.change_no DESC LIMIT 1) w ON true
    LEFT JOIN LATERAL (SELECT r.state,r.change_no FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c.id,p.id)
      AND r.thing_id IS NOT DISTINCT FROM thing ORDER BY r.change_no DESC LIMIT 1) n ON true
$$;

-- What a company answers of its things on a day; one row for each thing. `answer`: the
-- newest row that had begun by then, 'none' before the first and after an end, NULL
-- where no row was ever written. `first_day` and `since` are of the newest row, a
-- beginning or an end. `carried`: what stood before the rows was carried over in this
-- customer. Not carried and no row: whoever asks reads the answer where it stood before.
CREATE FUNCTION north_star_internal.thing_answers(c uuid,asked text,things uuid[],on_day date)
RETURNS TABLE(thing uuid,answer text,first_day date,since timestamptz,carried boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT i.id,CASE WHEN n.change_no IS NOT NULL THEN CASE WHEN d.state='begun' THEN d.answer ELSE 'none' END END,n.from_day,n.changed_at,
      EXISTS (SELECT FROM platform.part_carried r WHERE (r.tenant_id,r.environment_id,r.question)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),asked))
    FROM north_star_internal.part_scope() a JOIN (SELECT DISTINCT x AS id FROM unnest(things) x) i ON c=coalesce(a.only_in,c)
    LEFT JOIN LATERAL (SELECT r.change_no,r.from_day,r.changed_at FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,asked,i.id) ORDER BY r.change_no DESC LIMIT 1) n ON true
    LEFT JOIN LATERAL (SELECT r.state,r.answer FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,asked,i.id) AND r.from_day<=on_day
      ORDER BY r.change_no DESC LIMIT 1) d ON true
$$;
-- The stock engine's own short word for it: 'none', 'batch' or 'number'.
CREATE FUNCTION north_star_internal.item_followed(company uuid,items uuid[],day date)
RETURNS TABLE(item uuid,answer text,first_day date,since timestamptz,carried boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.thing,a.answer,a.first_day,a.since,a.carried FROM north_star_internal.thing_answers(company,'stock.followed',items,day) a
$$;

-- The table a type of record stands in, by the live release.
CREATE FUNCTION north_star_internal.part_table(t uuid,e uuid,entity text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x->>'physicalTableName' FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') x
    WHERE x->>'entityId'=entity AND x->>'physicalTableName' ~ '^nsm_t_[a-z0-9]{1,57}$'
$$;
-- Written by the transaction that asks: the row is seen, and yet its writer is not done.
-- A transaction does not stand in its own snapshot, so the snapshot cannot say it; its
-- status can, for a savepoint too. A row has the short number of its writer (32 bits).
CREATE FUNCTION north_star_internal.part_written_here(x xid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(pg_xact_status((CASE WHEN w.whole>w.next+2147483648 THEN w.whole-4294967296 ELSE w.whole END)::text::xid8)='in progress',false)
    FROM (SELECT m.next,(m.next>>32<<32)|x::text::bigint AS whole
      FROM (SELECT greatest(pg_snapshot_xmax(pg_current_snapshot())::text::bigint,pg_current_xact_id_if_assigned()::text::bigint) AS next) m) w
$$;

-- An ending has no go-live, and one that has goes to a design that knows the act still: so
-- `under_way_kept` (0480) takes nothing back. Open requests for a yes to an act that
-- starts something of the part are taken back here, in these companies, as a change of
-- the design takes them back, and whoever asked is told on the record.
CREATE FUNCTION north_star_internal.part_requests_back(t uuid,e uuid,named text,companies uuid[]) RETURNS void
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  UPDATE platform.record_move_approvals a SET withdrawn_at=clock_timestamp(),withdrawn_by_release=p.release_id
    FROM platform.active_release_pointers p,north_star_internal.part_things_now(t,e) x
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND x.part=named AND (a.tenant_id,a.environment_id)=(t,e) AND a.legal_entity_id=ANY(companies)
      AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL AND a.operation_id=ANY(x.acts) AND a.operation_id<>ALL(x.finishes)
$$;

-- DOOR 2, the owner's seat. For a company it is alone with the live version. For a
-- thing in it the caller has taken its stock first; the version is SHARED, never taken
-- alone, for a posting takes its stock first too and the other way round both would
-- wait for ever. Then the thing's own row is locked and changed (its values stay), as
-- every posting locks it.
-- `day` NULL is today, and no other day begins or ends anything: a row for tomorrow
-- would stop today. `after`: what had moved by then, so that a clock that steps back
-- stops nobody. What the part answers is read from the part, never from the caller.
CREATE FUNCTION platform.part_row_add(c uuid,named text,thing_type text,thing uuid,becomes text,day date,after timestamptz)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  of platform.part_things; was platform.part_rows; at timestamptz; today date; stored text; n bigint; before text:=current_setting('lock_timeout'); BEGIN
  IF NOT north_star_internal.part_owner() THEN RAISE EXCEPTION 'part.denied' USING ERRCODE='42501'; END IF;
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'part.requiresReadCommitted'; END IF;
  IF becomes IS NULL OR becomes NOT IN ('chosen','begun','ending') OR (thing IS NULL)<>(thing_type IS NULL)
    OR thing IS NOT NULL AND becomes='chosen' THEN RAISE EXCEPTION 'part.invalid'; END IF;
  IF thing IS NULL THEN PERFORM platform.part_alone();
  ELSE
    PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) AND p.release_id IS NOT NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'part.notLive'; END IF;
    stored:=north_star_internal.part_table(t,e,thing_type);
    IF stored IS NULL THEN RAISE EXCEPTION 'part.thingUnknown'; END IF;
    EXECUTE format('UPDATE north_star_module.%I SET revision=revision WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',stored) USING t,e,thing;
    GET DIAGNOSTICS n=ROW_COUNT;
    IF n<>1 THEN RAISE EXCEPTION 'part.thingUnknown'; END IF; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'part.companyUnknown'; END IF;
  SELECT * INTO of FROM north_star_internal.part_things_now(t,e) x WHERE x.part=named;
  IF of.part IS NULL OR of.width='design' OR thing IS NOT NULL AND of.width<>'item' THEN RAISE EXCEPTION 'part.unknown'; END IF;
  SELECT * INTO was FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=(t,e,c,named)
    AND r.thing_id IS NOT DISTINCT FROM thing ORDER BY r.change_no DESC LIMIT 1;
  IF becomes='ending' AND coalesce(was.state,'ending')='ending' THEN RAISE EXCEPTION 'part.notThere'; END IF;
  IF becomes<>'ending' AND (was.state='begun' OR was.state=becomes) THEN RAISE EXCEPTION 'part.thereAlready'; END IF;
  IF thing IS NOT NULL AND becomes='begun' THEN
    IF NOT EXISTS (SELECT FROM platform.part_state(ARRAY[c],ARRAY[named],NULL) s WHERE s.state='there') THEN RAISE EXCEPTION 'part.companyHasNot'; END IF;
    IF EXISTS (SELECT FROM (SELECT DISTINCT ON (r.part) r.part,r.state FROM platform.part_rows r
        WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=(t,e,c,of.question,thing) ORDER BY r.part,r.change_no DESC) x
      WHERE x.state='begun' AND x.part<>named) THEN RAISE EXCEPTION 'part.oneAnswer'; END IF; END IF;
  at:=clock_timestamp(); today:=north_star_internal.inventory_business_period(t,at);
  IF day IS NOT NULL AND day<>today AND NOT (thing IS NULL AND day='-infinity') THEN RAISE EXCEPTION 'part.dayNotToday'; END IF;
  IF after>at+interval '1 day' THEN RAISE EXCEPTION 'part.momentAhead'; END IF;
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,question,answer,door,principal_id,changed_at)
    VALUES(t,e,c,named,thing,becomes,coalesce(day,today),CASE WHEN thing IS NOT NULL THEN of.question END,CASE WHEN thing IS NOT NULL THEN of.answer END,'owner',
      nullif(current_setting('north_star.principal_id',true),'')::uuid,greatest(at,after,was.changed_at)) RETURNING change_no INTO n;
  IF thing IS NULL AND becomes='ending' THEN
    PERFORM set_config('lock_timeout','2000ms',true); BEGIN
      PERFORM north_star_internal.part_requests_back(t,e,named,ARRAY[c]);
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'part.busy'; END;
    PERFORM set_config('lock_timeout',before,true); END IF;
  RETURN n; END $$;

-- DOOR 3, the making of a thing, or an edit of one that never moved: the answer in its
-- box ('batch'; NULL or 'none': it is not followed) becomes its row, from the
-- beginning, in each company that has the part. Only in the very transaction that
-- wrote the thing, and never over a row that began on a day: that one has moved. The
-- right is that of writing the thing, which its writer asked. Gives how many rows.
CREATE FUNCTION north_star_internal.part_thing_made(thing_type text,thing uuid,asked text,answers text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  one record; written xid; stored text; many integer:=0; BEGIN
  IF t IS NULL OR e IS NULL OR who IS NULL THEN RAISE EXCEPTION 'part.denied' USING ERRCODE='42501'; END IF;
  IF thing IS NULL OR asked IS NULL THEN RAISE EXCEPTION 'part.invalid'; END IF;
  FOR one IN SELECT h.company_id,x.part,x.answer,r.state,r.from_day FROM north_star_internal.part_things_now(t,e) x
      JOIN LATERAL (SELECT DISTINCT ON (y.company_id) y.company_id,y.state FROM platform.part_rows y
        WHERE (y.tenant_id,y.environment_id,y.part)=(t,e,x.part) AND y.thing_id IS NULL ORDER BY y.company_id,y.change_no DESC) h ON h.state='begun'
      LEFT JOIN LATERAL (SELECT y.state,y.from_day FROM platform.part_rows y WHERE (y.tenant_id,y.environment_id,y.company_id,y.part,y.thing_id)=
        (t,e,h.company_id,x.part,thing) ORDER BY y.change_no DESC LIMIT 1) r ON true
      WHERE x.width='item' AND x.question=asked AND coalesce(r.state='begun',false)<>coalesce(x.answer=answers,false)
      -- What ends stands before what begins, so the newest row is the one that counts.
      ORDER BY coalesce(x.answer=answers,false),h.company_id,x.part LOOP
    IF written IS NULL THEN
      stored:=north_star_internal.part_table(t,e,thing_type);
      IF stored IS NULL THEN RAISE EXCEPTION 'part.thingUnknown'; END IF;
      EXECUTE format('SELECT xmin FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',stored) INTO written USING t,e,thing;
      IF written IS NULL THEN RAISE EXCEPTION 'part.thingUnknown'; END IF;
      IF NOT north_star_internal.part_written_here(written) THEN RAISE EXCEPTION 'part.notInTheWrite' USING ERRCODE='42501'; END IF; END IF;
    IF one.from_day>'-infinity' THEN RAISE EXCEPTION 'part.thingHasMoved'; END IF;
    INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,question,answer,door,principal_id,changed_at)
      VALUES(t,e,one.company_id,one.part,thing,CASE WHEN one.answer=answers THEN 'begun' ELSE 'ending' END,'-infinity',asked,one.answer,'thing',who,'-infinity');
    many:=many+1; END LOOP;
  RETURN many; END $$;

-- DOOR 1, a go-live. Asked once, after the switch and in its transaction; it finds by
-- itself what went live, what was approved and which companies there are.
--   What a part consists of is read from the design that went live: each entry of
-- `partsAway` with a `width`. A part that had one and is in it no more is of the whole
-- customer again. A step back (0480) writes nothing.
--   Rows are written the first time a release goes live, for a change that was approved
-- (never for an upgrade), from its members `declareEnginePart` with `companies`:
-- [{"company": id, "state": "begun" | "chosen"}]. They are all that have the part from
-- now on. Every other company that had it until then gets `ending`: what is out there
-- can still be taken back. A part that the whole customer had and that becomes one by
-- company without a word of which is refused, for nobody could finish anything.
CREATE FUNCTION north_star_internal.part_go_live() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  p platform.active_release_pointers; went platform.release_activation_swap_receipts; said platform.release_approvals; written xid;
  design jsonb; before jsonb; entries jsonb; wide jsonb; members jsonb:='[]'; named jsonb; payload bytea;
  one record; master text; every uuid[]; first_time boolean; at timestamptz:=clock_timestamp(); today date; many integer:=0; more integer; BEGIN
  SELECT * INTO p FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e);
  SELECT r.* INTO went FROM platform.release_activation_swap_receipts r WHERE (r.tenant_id,r.environment_id,r.activated_release_id,r.fence)=(t,e,p.release_id,p.fence);
  SELECT r.xmin INTO written FROM platform.release_activation_swap_receipts r WHERE r.swap_receipt_id=went.swap_receipt_id;
  IF written IS NULL OR NOT north_star_internal.part_written_here(written) THEN RAISE EXCEPTION 'part.notInTheSwitch' USING ERRCODE='42501'; END IF;
  IF north_star_internal.release_goes_back(t,e,went.previous_release_id,p.release_id) THEN RETURN 0; END IF;
  -- Most designs have no part away: they are not read as JSON.
  SELECT CASE WHEN strpos(d.said,'"partsAway"')>0 THEN d.said::jsonb END INTO design FROM platform.tenant_releases r
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    CROSS JOIN LATERAL convert_from(v.desired_state,'UTF8') d(said) WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,p.release_id);
  entries:=coalesce(design->'partsAway','[]');
  SELECT coalesce(jsonb_object_agg(x->>'partId',x),'{}') INTO wide FROM jsonb_array_elements(entries) x WHERE x->>'width' IN ('company','item');
  IF EXISTS (SELECT FROM jsonb_array_elements(entries) x WHERE x ? 'width' AND coalesce(x->>'width','') NOT IN ('design','company','item')) THEN
    RAISE EXCEPTION 'part.thingsUnreadable'; END IF;
  IF wide='{}' AND NOT EXISTS (SELECT FROM platform.part_things x WHERE (x.tenant_id,x.environment_id)=(t,e)) THEN RETURN 0; END IF;

  SELECT * INTO said FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.approval_id)=(t,e,went.approval_id);
  first_time:=said.customization_upgrade_id IS NULL AND NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts r
    WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.fence<p.fence AND p.release_id IN (r.activated_release_id,r.previous_release_id));
  IF first_time THEN
    FOR one IN SELECT x->>'patch' AS patch,x->>'digest' AS digest FROM jsonb_array_elements(coalesce(said.approved_changes,'[]')) x LOOP
      SELECT k.payload INTO payload FROM platform.customization_patches k WHERE (k.tenant_id,k.environment_id,k.patch_id)=(t,e,one.patch::uuid);
      IF payload IS NULL OR encode(sha256(payload),'hex')<>one.digest THEN RAISE EXCEPTION 'part.changeAltered'; END IF;
      members:=members||coalesce((SELECT jsonb_agg(m) FROM (SELECT convert_from(payload,'UTF8')::jsonb AS whole) w
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN w.whole->>'kind'='changeSet' THEN w.whole->'patches' ELSE jsonb_build_array(w.whole) END) m
        WHERE m->>'kind'='declareEnginePart' AND m ? 'companies'),'[]'); END LOOP;
    IF EXISTS (SELECT FROM jsonb_array_elements(members) m WHERE NOT wide ? (m->>'part')) THEN RAISE EXCEPTION 'part.notByCompany'; END IF;
    SELECT d.said::jsonb INTO before FROM platform.tenant_releases r
      JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
      CROSS JOIN LATERAL convert_from(v.desired_state,'UTF8') d(said)
      WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,went.previous_release_id) AND strpos(d.said,'"partsAway"')>0;
    today:=north_star_internal.inventory_business_period(t,at);
    FOR one IN SELECT w.key AS part,x.width AS was_width,
          EXISTS (SELECT FROM jsonb_array_elements(coalesce(before->'partsAway','[]')) b WHERE b->>'partId'=w.key) AS was_away
        FROM jsonb_object_keys(wide) w(key) LEFT JOIN north_star_internal.part_things_now(t,e) x ON x.part=w.key ORDER BY w.key LOOP
      -- The last word of the change on this part.
      SELECT m->'companies' INTO named FROM jsonb_array_elements(members) WITH ORDINALITY x(m,place) WHERE m->>'part'=one.part ORDER BY place DESC LIMIT 1;
      IF named IS NULL THEN
        IF coalesce(one.was_width,'design')='design' AND NOT one.was_away AND went.previous_release_id IS NOT NULL THEN
          RAISE EXCEPTION 'part.companiesNotSaid' USING DETAIL=one.part; END IF;
        CONTINUE; END IF;
      IF every IS NULL THEN
        SELECT x->>'physicalTableName' INTO STRICT master FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') x WHERE x ? 'legalEntityMaster';
        -- One that is archived too: brought back, it has what it had.
        EXECUTE format('SELECT coalesce(array_agg(record_id),''{}'') FROM north_star_module.%I WHERE (tenant_id,environment_id)=($1,$2)',master) INTO every USING t,e; END IF;
      IF EXISTS (SELECT FROM jsonb_array_elements(named) x WHERE coalesce(x->>'state','') NOT IN ('begun','chosen')
          OR NOT north_star_internal.tax_company_live((x->>'company')::uuid,false)) THEN RAISE EXCEPTION 'part.companyUnknown' USING DETAIL=one.part; END IF;
      WITH now AS (SELECT c.id,(SELECT r.state FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=(t,e,c.id,one.part)
            AND r.thing_id IS NULL ORDER BY r.change_no DESC LIMIT 1) AS state,
          (SELECT x->>'state' FROM jsonb_array_elements(named) x WHERE (x->>'company')::uuid=c.id LIMIT 1) AS wanted FROM unnest(every) c(id)),
        next AS (SELECT n.id,n.state,CASE WHEN n.wanted IS NOT NULL THEN CASE WHEN n.state='begun' THEN 'begun' ELSE n.wanted END
            WHEN n.state IN ('begun','chosen') OR n.state IS NULL AND coalesce(one.was_width,'design')='design' AND NOT one.was_away THEN 'ending' END AS becomes FROM now n)
      INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
        SELECT t,e,n.id,one.part,n.becomes,today,'goLive',said.approving_human_id,at FROM next n
          WHERE n.becomes IS NOT NULL AND n.becomes IS DISTINCT FROM n.state ORDER BY n.id;
      GET DIAGNOSTICS more=ROW_COUNT; many:=many+more; END LOOP; END IF;

  INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,open,question,answer,release_id)
    SELECT t,e,n.* ,p.release_id FROM (
      SELECT w.key AS part,x->>'width' AS width,x->>'label' AS label,a.acts,a.finishes,a.reads,a.pages,a.stops,coalesce(x->'boxes','[]') AS boxes,
          x->>'open' AS open,x#>>'{answers,question}' AS question,x#>>'{answers,is}' AS answer
        FROM jsonb_each(wide) w(key,x) CROSS JOIN LATERAL (SELECT
          ARRAY(SELECT jsonb_array_elements_text(coalesce(x->'acts','[]'))) AS acts,ARRAY(SELECT jsonb_array_elements_text(coalesce(x->'finishes','[]'))) AS finishes,
          ARRAY(SELECT jsonb_array_elements_text(coalesce(x->'reads','[]'))) AS reads,ARRAY(SELECT jsonb_array_elements_text(coalesce(x->'pages','[]'))) AS pages,
          ARRAY(SELECT jsonb_array_elements_text(coalesce(x->'stops','[]'))) AS stops) a
      UNION ALL SELECT o.part,'design',o.label,'{}','{}','{}','{}','{}','[]',NULL,NULL,NULL
        FROM north_star_internal.part_things_now(t,e) o WHERE o.width<>'design' AND NOT wide ? o.part) n
    WHERE NOT EXISTS (SELECT FROM north_star_internal.part_things_now(t,e) o WHERE o.part=n.part
      AND (o.width,o.label,o.acts,o.finishes,o.reads,o.pages,o.stops,o.boxes) IS NOT DISTINCT FROM (n.width,n.label,n.acts,n.finishes,n.reads,n.pages,n.stops,n.boxes)
      AND (o.open,o.question,o.answer) IS NOT DISTINCT FROM (n.open,n.question,n.answer))
    ORDER BY n.part;
  PERFORM north_star_internal.part_requests_back(t,e,x.part,array_agg(x.company_id)) FROM platform.part_rows x
    WHERE (x.tenant_id,x.environment_id,x.door,x.state,x.changed_at)=(t,e,'goLive','ending',at) GROUP BY x.part;
  RETURN many; END $$;

-- 0480's question, for one company. What is of no company alone counts for each: it may
-- be of this one. Without a company (NULL) the answer is that of 0480.
CREATE FUNCTION north_star_internal.under_way(t uuid,e uuid,c uuid)
RETURNS TABLE (sort text,part text,many bigint) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'clock',h.block_id,count(*) FROM platform.time_entry_heads h
    WHERE (h.tenant_id,h.environment_id,h.state)=(t,e,'open') AND (c IS NULL OR coalesce(h.company_id,c)=c) GROUP BY h.block_id
  UNION ALL SELECT CASE WHEN f.state='inUse' THEN 'out' ELSE 'held' END,
      CASE WHEN f.state='inUse' OR f.group_id IS NULL THEN f.slot_id ELSE coalesce(f.binding#>>'{exactSet,id}','kit') END,
      count(DISTINCT CASE WHEN f.state='inUse' THEN f.booking_id ELSE coalesce(f.group_id,f.booking_id) END)
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.parent_id IS NULL
      AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
      AND (f.state='inUse' OR (f.state='confirmed' AND upper(f.agreed_interval)>north_star_internal.booking_now())
        OR (f.state='hold' AND f.deadline>north_star_internal.booking_now() AND upper(f.agreed_interval)>north_star_internal.booking_now()))
      AND (c IS NULL OR coalesce((SELECT o.company_id FROM platform.booking_owner_cursors o WHERE (o.tenant_id,o.environment_id,o.owner_key)=(t,e,f.owner_key)),
        (SELECT r.company_id FROM platform.booking_resources r WHERE (r.tenant_id,r.environment_id,r.resource_key)=(t,e,f.resource_key)),c)=c) GROUP BY 1,2
$$;
CREATE OR REPLACE FUNCTION north_star_internal.under_way(t uuid,e uuid)
RETURNS TABLE (sort text,part text,many bigint) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT * FROM north_star_internal.under_way(t,e,NULL)
$$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['north_star_internal.part_row_kept()','north_star_internal.stock_part_id(text)','north_star_internal.part_owner()',
      'platform.part_alone()','north_star_internal.part_scope()','north_star_internal.part_things_now(uuid,uuid)','platform.parts_of(text[])','platform.part_state(uuid[],text[],uuid)',
      'north_star_internal.thing_answers(uuid,text,uuid[],date)','north_star_internal.item_followed(uuid,uuid[],date)',
      'north_star_internal.part_table(uuid,uuid,text)','north_star_internal.part_written_here(xid)',
      'north_star_internal.part_requests_back(uuid,uuid,text,uuid[])',
      'platform.part_row_add(uuid,text,text,uuid,text,date,timestamptz)','north_star_internal.part_thing_made(text,uuid,text,text)',
      'north_star_internal.part_go_live()','north_star_internal.under_way(uuid,uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
-- What is asked is asked by the pages, by the engines and the record writer (the module role), and by the login of an outside program.
GRANT EXECUTE ON FUNCTION platform.parts_of(text[]),platform.part_state(uuid[],text[],uuid),north_star_internal.thing_answers(uuid,text,uuid[],date),
  north_star_internal.item_followed(uuid,uuid[],date) TO north_star_runtime,north_star_module_runtime,north_star_program;
GRANT EXECUTE ON FUNCTION platform.part_alone(),platform.part_row_add(uuid,text,text,uuid,text,date,timestamptz) TO north_star_runtime;
-- The record writer works as the module role.
GRANT EXECUTE ON FUNCTION north_star_internal.part_thing_made(text,uuid,text,text) TO north_star_module_runtime;
-- The two logins that make a release live (0302).
GRANT EXECUTE ON FUNCTION north_star_internal.part_go_live() TO north_star_runtime,north_star_activation_verifier;
-- 0469: the login that answers a program writes none of these tables.
SELECT north_star_internal.program_guard_tables();
