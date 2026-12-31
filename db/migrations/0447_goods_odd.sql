-- GOODS-ODD-1: goods used on a record that the list of stock does not have, and another cost of used goods for one record.
--
-- Three tables, each only added to and granted to no login. Nothing here moves stock, values it or writes the books: a
-- note stands beside the stock until somebody settles it, and what a used thing counts on a record stands beside its
-- movement. Closed until the installer opens `usedBeyond` and `workCost` (0277); closed again, what stands can be settled.
-- Two rights, `useBeyond` and `setWorkCost`, each a tick on a role of the company's own; nobody has one until then.
CREATE TABLE platform.goods_beyond (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  note_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The record it was used on, and the line that asks for it.
  entity_id text NOT NULL, record_id uuid NOT NULL, line_entity_id text NOT NULL, line_id uuid NOT NULL,
  item_id uuid NOT NULL, base_unit_id text NOT NULL,
  quantity numeric NOT NULL CHECK (quantity>0),
  -- What one is estimated to cost, and where that comes from. Without one nothing is known, which is no nought.
  unit_cost numeric CHECK (unit_cost>=0), currency_code text REFERENCES platform.ledger_currencies(currency_code),
  cost_from text NOT NULL CHECK (cost_from IN ('average','last','typed','unknown')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, noted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The form that noted it: a form does its work once.
  request_key uuid NOT NULL,
  CHECK ((unit_cost IS NULL)=(currency_code IS NULL) AND (unit_cost IS NULL)=(cost_from='unknown')),
  UNIQUE (tenant_id,environment_id,principal_id,request_key),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX goods_beyond_record ON platform.goods_beyond(tenant_id,environment_id,company_id,record_id);
CREATE INDEX goods_beyond_line ON platform.goods_beyond(tenant_id,environment_id,company_id,line_id);
CREATE INDEX goods_beyond_item ON platform.goods_beyond(tenant_id,environment_id,item_id);
CREATE TABLE platform.goods_beyond_settled (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  settled_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES platform.goods_beyond(note_id),
  -- They came in after all; the list was counted wrong; or they were not used. The first two are taken with a slip.
  answer text NOT NULL CHECK (answer IN ('received','miscounted','notUsed')),
  quantity numeric NOT NULL CHECK (quantity>0),
  -- That slip. It counts once it moved the goods, never before: a slip that is thrown away settles nothing.
  slip_entity_id text, slip_id uuid,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, settled_at timestamptz NOT NULL DEFAULT clock_timestamp(), request_key uuid NOT NULL,
  CHECK ((answer='notUsed')=(slip_id IS NULL) AND (slip_id IS NULL)=(slip_entity_id IS NULL)),
  UNIQUE (tenant_id,environment_id,principal_id,request_key),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX goods_beyond_settled_note ON platform.goods_beyond_settled(note_id);
CREATE TABLE platform.goods_work_costs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  -- The movement that took the goods for the record. The newest row counts; without a cost it is the books' again.
  movement_id uuid NOT NULL, number bigint GENERATED ALWAYS AS IDENTITY,
  unit_cost numeric CHECK (unit_cost>=0), currency_code text NOT NULL REFERENCES platform.ledger_currencies(currency_code),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, said_at timestamptz NOT NULL DEFAULT clock_timestamp(), request_key uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id,number),
  UNIQUE (tenant_id,environment_id,principal_id,request_key),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE FUNCTION north_star_internal.goods_odd_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'goodsOdd.kept' USING ERRCODE='55000'; END $$;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['goods_beyond','goods_beyond_settled','goods_work_costs'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.goods_odd_kept()',one);
    -- A note, a settlement and a cost are a person's: no robot stands behind one (0245).
    EXECUTE format('CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person(''principal_id'')',one); END LOOP; END $$;

-- Whether whoever asks holds the tick in this very company, which has to be one that lives.
CREATE FUNCTION north_star_internal.goods_odd_right(c uuid,mark text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT mark IN ('uses_beyond','sets_work_cost') AND north_star_internal.tax_company_live(c,false)
    AND north_star_internal.ledger_may(c,'northstar.roles:permission.'||mark,'northstar.roles:scope.'||mark)
$$;
-- What this person may do in one company: note what is used beyond the list, settle it, and say another cost for a
-- record, which takes the right to see what goods cost as well. `sees`: that right alone.
CREATE FUNCTION platform.goods_odd_may(c uuid,released uuid,OUT beyond boolean,OUT settle boolean,OUT cost boolean,OUT sees boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_part_open('usedBeyond') AND u.has,u.has,
      north_star_internal.stock_part_open('workCost') AND north_star_internal.goods_odd_right(c,'sets_work_cost') AND s.sees,s.sees
    FROM (SELECT north_star_internal.goods_odd_right(c,'uses_beyond') AS has) u,
      (SELECT north_star_internal.stock_cost_right(c,released) AS sees) s
$$;
-- Whether these records are live ones of this very company, by the storage of this release.
CREATE FUNCTION north_star_internal.goods_odd_there(c uuid,released uuid,entity text,record uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); tab text; there boolean; BEGIN
  SELECT x->>'physicalTableName' INTO tab FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,released)->'entities') x
    WHERE x->>'entityId'=entity AND x ? 'legalEntity';
  IF tab IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I x WHERE (x.tenant_id,x.environment_id,x.legal_entity_id,x.record_id)=($1,$2,$3,$4)
    AND x.archived_at IS NULL)',tab) INTO there USING t,e,c,record;
  RETURN there; END $$;
-- What one of an item is estimated to cost now: the average of what lies there, else what the last of it cost.
CREATE FUNCTION north_star_internal.goods_beyond_estimate(c uuid,item uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE told jsonb:=north_star_internal.cost_plan_unit(c,item,'{}'); BEGIN
  IF told ? 'unit' THEN RETURN jsonb_build_object('unit',told->>'unit','currency',told->>'currency','from','average'); END IF;
  SELECT jsonb_build_object('unit',trim_scale(round(abs(k.minor_delta/power(10::numeric,k.minor_scale)/m.quantity_delta),18))::text,'currency',k.currency,'from','last') INTO told
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND m.quantity_delta<>0 AND m.disposition='complete' ORDER BY m.effective_at DESC,m.recorded_at DESC,m.movement_id,k.currency LIMIT 1;
  RETURN coalesce(told,'{}'); END $$;
-- The same, told to whoever may see what goods cost and to nobody else.
CREATE FUNCTION platform.goods_beyond_cost(c uuid,released uuid,item uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN north_star_internal.stock_cost_right(c,released) THEN north_star_internal.goods_beyond_estimate(c,item) END
$$;

-- How much of each note is not settled: a slip settles what it was made for once its goods moved.
CREATE FUNCTION north_star_internal.goods_beyond_left(c uuid,notes uuid[]) RETURNS TABLE(note_id uuid,quantity numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT n.note_id,greatest(n.quantity-coalesce((SELECT sum(s.quantity) FROM platform.goods_beyond_settled s WHERE s.note_id=n.note_id
      AND (s.slip_id IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_record_id,m.source_entity_id,m.effect)=
        (n.tenant_id,n.environment_id,n.company_id,s.slip_id,s.slip_entity_id,'issue')))),0),0)
    FROM platform.goods_beyond n WHERE (n.tenant_id,n.environment_id,n.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND n.note_id=ANY(notes)
$$;
-- And of each of these lines: so much of it was used already, and an ordinary Take leaves it out. No amount is in it.
CREATE FUNCTION north_star_internal.goods_beyond_of_lines(c uuid,lines uuid[]) RETURNS TABLE(line_id uuid,quantity numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT n.line_id,sum(l.quantity) FROM platform.goods_beyond n
    JOIN north_star_internal.goods_beyond_left(c,ARRAY(SELECT x.note_id FROM platform.goods_beyond x WHERE (x.tenant_id,x.environment_id,x.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND x.line_id=ANY(lines))) l USING (note_id)
    WHERE l.quantity>0 GROUP BY n.line_id
$$;

-- Notes goods that were used on a line and that the list does not have. The caller has locked the record and read, under
-- that lock, that the line asks for so many. An estimate is typed only by who may see what goods cost.
CREATE FUNCTION platform.goods_beyond_note(c uuid,released uuid,entity text,record uuid,line_entity text,line uuid,item uuid,unit text,
  many text,typed text,cur text,why text,form uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; told jsonb; made uuid; BEGIN
  IF NOT north_star_internal.stock_part_open('usedBeyond') THEN RAISE EXCEPTION 'goodsOdd.notOpen'; END IF;
  IF NOT north_star_internal.goods_odd_right(c,'uses_beyond') THEN RAISE EXCEPTION 'goodsOdd.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'goodsOdd.reasonRequired'; END IF;
  IF form IS NULL OR who IS NULL OR item IS NULL OR unit IS NULL OR many !~ '^[0-9]{1,20}([.][0-9]{1,18})?$' OR many::numeric<=0 THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.goods-beyond:'||t||':'||e||':'||line,0));
  SELECT n.note_id INTO made FROM platform.goods_beyond n WHERE (n.tenant_id,n.environment_id,n.principal_id,n.request_key)=(t,e,who,form);
  IF FOUND THEN RETURN made; END IF;
  IF NOT (north_star_internal.goods_odd_there(c,released,entity,record) AND north_star_internal.goods_odd_there(c,released,line_entity,line)) THEN
    RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  IF typed IS NOT NULL THEN
    IF NOT north_star_internal.stock_cost_right(c,released) THEN RAISE EXCEPTION 'goodsOdd.costDenied'; END IF;
    IF typed !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' OR NOT EXISTS (SELECT FROM platform.ledger_currencies u WHERE u.currency_code=cur) THEN
      RAISE EXCEPTION 'goodsOdd.changed'; END IF;
    told:=jsonb_build_object('unit',typed,'currency',cur,'from','typed');
  ELSE told:=north_star_internal.goods_beyond_estimate(c,item); END IF;
  INSERT INTO platform.goods_beyond(tenant_id,environment_id,company_id,entity_id,record_id,line_entity_id,line_id,item_id,base_unit_id,quantity,
      unit_cost,currency_code,cost_from,reason,principal_id,request_key)
    VALUES (t,e,c,entity,record,line_entity,line,item,unit,many::numeric,(told->>'unit')::numeric,told->>'currency',coalesce(told->>'from','unknown'),btrim(why),who,form)
    RETURNING note_id INTO made;
  RETURN made; END $$;

-- Settles so many of a note. With a slip it counts from the moment the slip moved them.
CREATE FUNCTION platform.goods_beyond_settle(c uuid,note uuid,said text,many text,slip_entity text,slip uuid,why text,form uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; n platform.goods_beyond; left_over numeric; made uuid; BEGIN
  IF NOT north_star_internal.goods_odd_right(c,'uses_beyond') THEN RAISE EXCEPTION 'goodsOdd.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'goodsOdd.reasonRequired'; END IF;
  IF form IS NULL OR who IS NULL OR many !~ '^[0-9]{1,20}([.][0-9]{1,18})?$' OR many::numeric<=0 THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  SELECT * INTO n FROM platform.goods_beyond x WHERE (x.tenant_id,x.environment_id,x.company_id,x.note_id)=(t,e,c,note);
  IF NOT FOUND THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.goods-beyond:'||t||':'||e||':'||n.line_id,0));
  SELECT s.settled_id INTO made FROM platform.goods_beyond_settled s WHERE (s.tenant_id,s.environment_id,s.principal_id,s.request_key)=(t,e,who,form);
  IF FOUND THEN RETURN made; END IF;
  SELECT l.quantity INTO left_over FROM north_star_internal.goods_beyond_left(c,ARRAY[note]) l;
  IF many::numeric>coalesce(left_over,0) THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  INSERT INTO platform.goods_beyond_settled(tenant_id,environment_id,note_id,answer,quantity,slip_entity_id,slip_id,reason,principal_id,request_key)
    VALUES (t,e,note,said,many::numeric,slip_entity,slip,btrim(why),who,form) RETURNING settled_id INTO made;
  RETURN made; END $$;

-- Says what one of the goods of a movement counts on its record; without a cost it is the books' again.
-- `was` is what it was said to count when the person read it, so nobody overwrites what somebody said meanwhile.
CREATE FUNCTION platform.goods_work_cost_say(c uuid,released uuid,movement uuid,was text,typed text,why text,form uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; cur text; many bigint; BEGIN
  IF NOT north_star_internal.stock_part_open('workCost') THEN RAISE EXCEPTION 'goodsOdd.notOpen'; END IF;
  IF NOT (north_star_internal.goods_odd_right(c,'sets_work_cost') AND north_star_internal.stock_cost_right(c,released)) THEN RAISE EXCEPTION 'goodsOdd.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'goodsOdd.reasonRequired'; END IF;
  IF form IS NULL OR who IS NULL OR (typed IS NOT NULL AND typed !~ '^[0-9]{1,12}([.][0-9]{1,6})?$') THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.goods-work-cost:'||t||':'||e||':'||movement,0));
  IF EXISTS (SELECT FROM platform.goods_work_costs w WHERE (w.tenant_id,w.environment_id,w.principal_id,w.request_key)=(t,e,who,form)) THEN RETURN false; END IF;
  IF (SELECT w.unit_cost FROM platform.goods_work_costs w WHERE (w.tenant_id,w.environment_id,w.company_id,w.movement_id)=(t,e,c,movement)
      ORDER BY w.number DESC LIMIT 1) IS DISTINCT FROM was::numeric THEN RAISE EXCEPTION 'goodsOdd.changed'; END IF;
  SELECT min(k.currency),count(DISTINCT k.currency) INTO cur,many FROM platform.inventory_movement_facts m
    JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,movement) AND m.effect='issue' AND m.disposition='complete' AND m.cost_object_record_id IS NOT NULL;
  -- Goods that cost something in two currencies have no one cost that could be said instead.
  IF many<>1 THEN RAISE EXCEPTION 'goodsOdd.noOneCost'; END IF;
  INSERT INTO platform.goods_work_costs(tenant_id,environment_id,company_id,movement_id,unit_cost,currency_code,reason,principal_id,request_key)
    VALUES (t,e,c,movement,typed::numeric,cur,btrim(why),who,form);
  RETURN true; END $$;

-- What THIS person's form did, told also when the right went away since: only their own.
CREATE FUNCTION platform.goods_odd_form_did(form uuid) RETURNS TABLE(act text,quantity text,slip_entity_id text,slip_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH me AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,nullif(current_setting('north_star.principal_id',true),'')::uuid AS p)
  SELECT 'note',trim_scale(n.quantity)::text,NULL::text,NULL::uuid FROM me JOIN platform.goods_beyond n ON (n.tenant_id,n.environment_id,n.principal_id,n.request_key)=(me.t,me.e,me.p,form)
  UNION ALL SELECT 'settle',trim_scale(s.quantity)::text,s.slip_entity_id,s.slip_id FROM me JOIN platform.goods_beyond_settled s ON (s.tenant_id,s.environment_id,s.principal_id,s.request_key)=(me.t,me.e,me.p,form)
  UNION ALL SELECT 'cost',NULL,NULL,NULL FROM me JOIN platform.goods_work_costs w ON (w.tenant_id,w.environment_id,w.principal_id,w.request_key)=(me.t,me.e,me.p,form)
$$;

-- The goods used on the records of a company, or of one of them, or with one movement: what stock gave, less what came back, with its cost in
-- the books and on the record; and what the list did not have, at its estimate, which is in no book. `seen`: whether
-- whoever asks may see what goods cost; without it no amount is told, and no word that there is another one.
-- The block that lists them asks first whether the reader may see the stock movements and those records.
CREATE FUNCTION north_star_internal.goods_used_of(c uuid,released uuid,record uuid,movement uuid)
RETURNS TABLE(row_id text,source text,entity_id text,record_id uuid,item_id uuid,unit text,quantity numeric,used numeric,state text,day date,
  currency text,scale smallint,books numeric,counts numeric,unit_counts numeric,changed text,reason text,by_name text,seen boolean,slip_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,north_star_internal.stock_cost_right(c,released) AS seen),
  took AS (
    SELECT m.*,b.quantity_delta AS back FROM at JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,c)
        AND m.effect='issue' AND m.cost_object_record_id IS NOT NULL AND (record IS NULL OR m.cost_object_record_id=record) AND (movement IS NULL OR m.movement_id=movement)
      LEFT JOIN LATERAL (SELECT sum(r.quantity_delta) AS quantity_delta FROM platform.inventory_movement_facts r
        WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)) b ON true),
  costed AS (
    SELECT k.movement_id,k.currency,k.minor_scale,(-(k.minor_delta+coalesce((SELECT sum(x.minor_delta) FROM platform.inventory_movement_facts r
          JOIN platform.inventory_cost_components x USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id,x.currency)=(k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)),0)))
        /power(10::numeric,k.minor_scale) AS books
      FROM took JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id))
  SELECT 's:'||m.movement_id||':'||coalesce(k.currency,''),'stock',m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.base_unit_id,
      -m.quantity_delta-coalesce(m.back,0),-m.quantity_delta,'taken',north_star_internal.inventory_business_period(m.tenant_id,m.effective_at),
      CASE WHEN at.seen THEN k.currency END,CASE WHEN at.seen THEN k.minor_scale END,CASE WHEN at.seen THEN round(k.books,k.minor_scale) END,
      CASE WHEN at.seen THEN round(CASE WHEN w.unit_cost IS NULL THEN k.books ELSE w.unit_cost*(-m.quantity_delta-coalesce(m.back,0)) END,k.minor_scale) END,
      CASE WHEN at.seen THEN w.unit_cost END,CASE WHEN at.seen THEN CASE WHEN w.unit_cost IS NULL THEN 'no' ELSE 'yes' END END,
      CASE WHEN at.seen AND w.unit_cost IS NOT NULL THEN w.reason END,CASE WHEN at.seen AND w.unit_cost IS NOT NULL THEN a.display_name::text END,at.seen,m.source_record_id
    FROM at CROSS JOIN took m LEFT JOIN costed k USING (movement_id)
      LEFT JOIN LATERAL (SELECT x.* FROM platform.goods_work_costs x WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.currency_code)=
        (m.tenant_id,m.environment_id,m.company_id,m.movement_id,k.currency) ORDER BY x.number DESC LIMIT 1) w ON true
      LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(m.tenant_id,m.environment_id,w.principal_id)
    WHERE -m.quantity_delta-coalesce(m.back,0)>0
  UNION ALL
  SELECT 'b:'||n.note_id,'beyond',n.entity_id,n.record_id,n.item_id,n.base_unit_id,l.quantity,n.quantity,
      CASE WHEN l.quantity>0 THEN 'open' ELSE coalesce(d.answer,'notUsed') END,north_star_internal.inventory_business_period(n.tenant_id,n.noted_at),
      CASE WHEN at.seen THEN n.currency_code END,CASE WHEN at.seen THEN u.minor_unit END,CASE WHEN at.seen AND n.unit_cost IS NOT NULL THEN round(0::numeric,u.minor_unit) END,
      CASE WHEN at.seen THEN round(n.unit_cost*l.quantity,u.minor_unit) END,CASE WHEN at.seen THEN n.unit_cost END,CASE WHEN at.seen THEN 'no' END,
      n.reason,a.display_name::text,at.seen,NULL::uuid
    FROM at JOIN platform.goods_beyond n ON (n.tenant_id,n.environment_id,n.company_id)=(at.t,at.e,c) AND movement IS NULL AND (record IS NULL OR n.record_id=record)
      JOIN LATERAL north_star_internal.goods_beyond_left(c,ARRAY[n.note_id]) l ON true
      LEFT JOIN platform.ledger_currencies u ON u.currency_code=n.currency_code
      LEFT JOIN LATERAL (SELECT s.answer FROM platform.goods_beyond_settled s WHERE s.note_id=n.note_id AND (s.slip_id IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_record_id,m.source_entity_id,m.effect)=(n.tenant_id,n.environment_id,n.company_id,s.slip_id,s.slip_entity_id,'issue')))
        ORDER BY s.settled_at DESC,s.settled_id LIMIT 1) d ON true
      LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(n.tenant_id,n.environment_id,n.principal_id)
$$;

-- One note, for whoever settles it.
CREATE FUNCTION north_star_internal.goods_beyond_one(c uuid,note uuid)
RETURNS TABLE(entity_id text,record_id uuid,line_entity_id text,line_id uuid,item_id uuid,unit text,quantity text,reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT n.entity_id,n.record_id,n.line_entity_id,n.line_id,n.item_id,n.base_unit_id,trim_scale(l.quantity)::text,n.reason FROM platform.goods_beyond n
    JOIN north_star_internal.goods_beyond_left(c,ARRAY[note]) l USING (note_id)
    WHERE (n.tenant_id,n.environment_id,n.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
$$;

REVOKE ALL ON FUNCTION north_star_internal.goods_odd_kept(),north_star_internal.goods_odd_right(uuid,text),platform.goods_odd_may(uuid,uuid),
  north_star_internal.goods_odd_there(uuid,uuid,text,uuid),north_star_internal.goods_beyond_estimate(uuid,uuid),platform.goods_beyond_cost(uuid,uuid,uuid),
  north_star_internal.goods_beyond_left(uuid,uuid[]),north_star_internal.goods_beyond_of_lines(uuid,uuid[]),
  platform.goods_beyond_note(uuid,uuid,text,uuid,text,uuid,uuid,text,text,text,text,text,uuid),platform.goods_beyond_settle(uuid,uuid,text,text,text,uuid,text,uuid),
  platform.goods_work_cost_say(uuid,uuid,uuid,text,text,text,uuid),platform.goods_odd_form_did(uuid),north_star_internal.goods_used_of(uuid,uuid,uuid,uuid),
  north_star_internal.goods_beyond_one(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.goods_odd_may(uuid,uuid),platform.goods_beyond_cost(uuid,uuid,uuid),
  platform.goods_beyond_note(uuid,uuid,text,uuid,text,uuid,uuid,text,text,text,text,text,uuid),platform.goods_beyond_settle(uuid,uuid,text,text,text,uuid,text,uuid),
  platform.goods_work_cost_say(uuid,uuid,uuid,text,text,text,uuid),platform.goods_odd_form_did(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.goods_beyond_of_lines(uuid,uuid[]),north_star_internal.goods_used_of(uuid,uuid,uuid,uuid),
  north_star_internal.goods_beyond_one(uuid,uuid) TO north_star_module_runtime;

-- A record is not put away while goods used on it stand open: 0406's text and one question more.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb:=nullif(current_setting('north_star.merging_names',true),'')::jsonb; busy jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  -- Which of the finished records that name the duplicate, or of their lines, still has a unit out,
  -- a booking, a running clock, a live customer link, clocked time not billed yet or goods the
  -- supplier still has to credit: a stage never says that. All in one answer.
  IF names IS NOT NULL THEN
    WITH n AS MATERIALIZED (SELECT DISTINCT x.e,x.r,x.t FROM jsonb_to_recordset(names) x(e text,r uuid,t jsonb)), live AS (
      SELECT f.state,o.entity_id AS e,o.record_id AS r FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
      UNION ALL SELECT f.state,d.entity_id,d.record_id FROM platform.booking_commitments f
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id)=(f.tenant_id,f.environment_id)
          AND d.resource_key IN (f.resource_key,f.assigned_unit_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
    ), hits AS (
      SELECT n.e,n.r,CASE WHEN live.state='inUse' THEN 1 ELSE 2 END AS rank FROM n JOIN live USING (e,r)
      UNION ALL SELECT n.e,n.r,3 FROM n JOIN platform.time_entry_heads h ON (h.entity_id,h.record_id)=(n.e,n.r)
        WHERE (h.tenant_id,h.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND h.ended_at IS NULL
      -- As contact_open_link_count (0140): a link of an older release no longer opens.
      UNION ALL SELECT n.e,n.r,4 FROM n JOIN platform.contact_grants g ON (g.entity_id,g.record_id)=(n.e,n.r)
        JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms m USING (tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING (tenant_id,environment_id,company_id,account_id,generation)
        WHERE (g.tenant_id,g.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      -- `t`: a button of this release bills the time of the record at its present stage. An ended entry
      -- stays open until an issued line holds it. Where only approved time is billed, one that ended, was
      -- corrected or was added after the record's present approval never is; an approval its history
      -- does not show is unknown, and said as such (8): the button may never bill that time.
      UNION ALL SELECT n.e,n.r,CASE WHEN n.t ? 'approved' AND entered.since IS NULL THEN 8 ELSE 5 END FROM n
        LEFT JOIN LATERAL (SELECT min(a.at) FILTER (WHERE a.rev>coalesce(a.before,0)) AS since
          FROM (SELECT d.recorded_at AS at,d.revision AS rev,
              max(d.revision) FILTER (WHERE NOT n.t->'approved' ? (c#>>'{newState,value}')) OVER () AS before
            FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=
                (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r::text)
              AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=n.t->>'field' AND c#>>'{newState,value}' IS NOT NULL) a) entered ON true
        WHERE n.t IS NOT NULL AND EXISTS (SELECT FROM platform.time_entry_heads h
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r)
            AND extract(epoch FROM h.ended_at-h.started_at)::bigint>0
            AND (NOT n.t ? 'approved' OR north_star_internal.time_approved(h,entered.since))
            AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
              WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',n.e,'recordId',n.r::text))
                AND s.sources#>'{0,entries}' ? h.entry_id::text))
          -- CLOCK-FIX-1: or something of invoiced time is due again, corrected or its invoice voided.
          OR n.t IS NOT NULL AND north_star_internal.time_still_due(n.e,n.r,(n.t->>'party')::uuid,n.t->>'currency',entered.since)
      -- Billed goods that went back: on the return, on the bill, on the arrival, on the part itself.
      UNION ALL SELECT n.e,n.r,6 FROM platform.stock_return_credits_due d
        JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
        JOIN platform.bill_clearing_claims b ON (b.tenant_id,b.environment_id,b.company_id,b.claim_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.bill_claim_id)
        JOIN n ON n.r=m.item_id OR (n.e,n.r) IN ((m.source_entity_id,m.source_record_id),(o.source_entity_id,o.source_record_id),(b.entity_id,b.record_id))
        WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0)
      -- BOOKING-EDGES-1: a record that has another one, or that another one has.
      UNION ALL SELECT n.e,n.r,7 FROM n JOIN north_star_internal.record_holds_among((SELECT array_agg(n.r) FROM n)) h ON (h.entity_id,h.record_id)=(n.e,n.r)
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held','timeUnapproved'])[h.rank]))
      INTO busy FROM (SELECT DISTINCT hits.r,hits.rank FROM hits) h;
    IF busy IS NOT NULL THEN RAISE EXCEPTION 'merge.namedLive' USING DETAIL=busy::text; END IF; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  -- KIND-COUNT-1: a kind that still has things; they could join no other one.
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources k ON k.resource_key=m.class_key
    WHERE (k.tenant_id,k.environment_id,k.entity_id,k.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)
      AND north_star_internal.booking_kind_of(m.class_key) IS NOT NULL) THEN RAISE EXCEPTION 'booking.kindHasThings'; END IF;
  -- MADE-COST-1: what still waits on an account goes back, or into goods, by the page of this very record: whatever puts it away.
  IF EXISTS (SELECT FROM (SELECT DISTINCT w.company_id FROM platform.cost_waits w WHERE (w.tenant_id,w.environment_id,w.entity_id,w.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)) w CROSS JOIN LATERAL north_star_internal.cost_waiting(w.company_id,entity,record))
    THEN RAISE EXCEPTION 'stockFinish.stillWaits'; END IF;
  -- GOODS-ODD-1: goods used on it, or on a line of it, that nobody settled yet; and an item of which some were.
  IF EXISTS (SELECT FROM platform.goods_beyond n CROSS JOIN LATERAL north_star_internal.goods_beyond_left(n.company_id,ARRAY[n.note_id]) l
      WHERE (n.tenant_id,n.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND record IN (n.record_id,n.line_id,n.item_id) AND l.quantity>0)
    THEN RAISE EXCEPTION 'goodsOdd.stillOpen'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  -- PRICE-KIND-1: prices for this item or group, or for this customer on one of them.
  IF EXISTS (SELECT FROM platform.billing_rate_tables b WHERE (b.tenant_id,b.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND b.selector->>'kind' IN ('record','item','group','customerItem','customerGroup','listGroup')
      AND record::text IN (b.selector->>'recordId',b.selector->>'itemId',b.selector->>'groupId',b.selector->>'customerId'))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets f WHERE (f.tenant_id,f.environment_id,f.entity_id,f.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL AND f.withdrawn_at IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;

-- The grants of the ticks as they stood, with these two (`roleChoiceGrants` is the twin).
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb, role jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    UNION SELECT 'northstar.ledger:permission.own_result_read','northstar.ledger:capability.own_result' FROM ticks WHERE t ? 'ownResult'
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.
    UNION SELECT 'northstar.roles:permission.adds_parties','northstar.roles:scope.adds_parties' FROM ticks WHERE t ? 'addParties' AND t ? 'customers'
    UNION SELECT 'northstar.roles:permission.prepares_month','northstar.roles:scope.prepares_month' FROM ticks WHERE t ? 'prepareMonth'
    UNION SELECT 'northstar.roles:permission.holds_stock','northstar.roles:scope.holds_stock' FROM ticks WHERE t ? 'holdStock'
    UNION SELECT 'northstar.roles:permission.releases_stock','northstar.roles:scope.releases_stock' FROM ticks WHERE t ? 'releaseStock'
    -- GOODS-ODD-1: who may use more than the list of stock says, and who may say another cost for one record.
    UNION SELECT 'northstar.roles:permission.uses_beyond','northstar.roles:scope.uses_beyond' FROM ticks WHERE t ? 'useBeyond'
    UNION SELECT 'northstar.roles:permission.sets_work_cost','northstar.roles:scope.sets_work_cost' FROM ticks WHERE t ? 'setWorkCost'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
    UNION SELECT replace(read.id,':entity.',':permission.document_send_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'sendPapers'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$function$;

-- What stays closed in the real sign-in as it stood, with these four.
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
      -- GOODS-ODD-1: refused goods on the lines of an arrival; and the buttons of goods beyond the list and of
      -- another cost for one record, by their own names beside that of every such button.
      ('declareStockCosts','$.**.refused'),
      ('addPopupActionRevision','$.**.action ? (@ == "useBeyond")'),
      ('addPopupActionRevision','$.**.action ? (@ == "settleBeyond")'),
      ('addPopupActionRevision','$.**.action ? (@ == "sayWorkCost")'),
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
      ('guardMove','$.**.kind ? (@ == "bankMatched")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- And what waits for a yes of its own, with these three.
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
      -- APPROVAL-STEPS-1: by its own name, also where the older forms are open.
      ('approvalSteps',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").inOrder')),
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
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")')),
      -- LOT-TRACE-1: who may hold stock, and who may let it go.
      ('stockHold',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "holdStock")')),
      ('stockRelease',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "releaseStock")')),
      -- GOODS-ODD-1: who may use more than the list says, and who may say another cost for one record.
      ('usedBeyond',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "useBeyond")')),
      ('workCost',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "setWorkCost")'))) part(name,stands)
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
    -- OUTSIDE-1-A5: nor several lists of lines, chosen lines, copied choices and addresses, nor a tax code.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.moreLines) || exists(@.only) || exists(@.answers) || @.kind == "answers"
        || exists(@.addresses) || exists(@.taxCode))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    -- OUTSIDE-1-A5: older parts of the same kind of line, closed alone and until now open inside a set. No
    -- ready form writes one of them.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.late')
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.taxCode')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**
      ? (exists(@.retireCustomerLinks) || exists(@.via) || @.kind == "linkedTable" || @.kind == "worked"
        || @.kind == "code" || @.documentKind == "label")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRecordType").**.pricedLines')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").**.beforeApproval')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "requireApproval").**
      ? (exists(@.argumentFields) || exists(@.changes) || exists(@.whileIn))')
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
    -- BANK-MATCH-1: nor what is booked with nobody asked, or waits until the bank showed its money.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareMatching").**.byItself')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')
    -- PAY-FILE-1: nor an amount in words, who changed a field, or a file in a layout or kept.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**.words')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "unchangedFor")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "saveListView").** ? (exists(@.fileLayout) || exists(@.fileOnce))')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
    -- GOODS-ODD-1: nor refused goods on the lines of an arrival.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareStockCosts").refused')
$$;
