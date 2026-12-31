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

-- Three tables more that no program writes for a person (0469): asked again behind the last new table.
SELECT north_star_internal.program_guard_tables();
-- How long they are kept (0486): each stands beside a movement of the stock, and is held with it.
SELECT north_star_internal.erasing_answer(x.named, x.holds, false, 'what stands beside a stock movement', '', '', x.held, x.wordless) FROM (VALUES
  ('goods_beyond', 'a stock movement', 'quantity reason unit_cost', 'base_unit_id cost_from currency_code entity_id line_entity_id'),
  ('goods_beyond_settled', 'a stock movement', 'quantity reason', 'answer slip_entity_id'),
  ('goods_work_costs', 'a stock movement', 'reason unit_cost', 'currency_code')) x(named, holds, held, wordless);

-- What it adds to four functions, each changed in place, so what another change put there stays; anything unexpected
-- stops here. A record is not put away while goods used on it stand open. The two ticks (`roleChoiceGrants` is the
-- twin): a note and a cost are a person's, so an app gets neither, whatever its role says. What stays closed in the real
-- sign-in: the part alone, and what waits for a yes of its own or inside a set (`onNoForm` in staff-review-kinds.ts).
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'require_record_archivable', $a$  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$a$, $b$  -- GOODS-ODD-1: goods used on it, or on a line of it, that nobody settled yet; and an item of which some were.
  IF EXISTS (SELECT FROM platform.goods_beyond n CROSS JOIN LATERAL north_star_internal.goods_beyond_left(n.company_id,ARRAY[n.note_id]) l
      WHERE (n.tenant_id,n.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND record IN (n.record_id,n.line_id,n.item_id) AND l.quantity>0)
    THEN RAISE EXCEPTION 'goodsOdd.stillOpen'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$b$),
      ('north_star_internal', 'staff_choice_grants', $a$    UNION SELECT 'northstar.roles:permission.releases_stock','northstar.roles:scope.releases_stock' FROM ticks WHERE t ? 'releaseStock'$a$, $b$    UNION SELECT 'northstar.roles:permission.releases_stock','northstar.roles:scope.releases_stock' FROM ticks WHERE t ? 'releaseStock'
    -- GOODS-ODD-1: who may use more than the list of stock says, and who may say another cost for one record.
    UNION SELECT 'northstar.roles:permission.uses_beyond','northstar.roles:scope.uses_beyond' FROM ticks WHERE t ? 'useBeyond' AND NOT t ? 'app'
    UNION SELECT 'northstar.roles:permission.sets_work_cost','northstar.roles:scope.sets_work_cost' FROM ticks WHERE t ? 'setWorkCost' AND NOT t ? 'app'$b$),
      ('north_star_internal', 'staff_member_closed_part', $a$      -- BILL-FIRST-1: how many days back stock may be dated.$a$, $b$      -- GOODS-ODD-1: refused goods on the lines of an arrival. The three buttons are closed as every engine's is.
      ('declareStockCosts','$.**.refused'),
      -- BILL-FIRST-1: how many days back stock may be dated.$b$),
      ('north_star_internal', 'staff_part_waits', $a$(@ == "releaseStock")'))) part(name,stands)$a$, $b$(@ == "releaseStock")')),
      -- GOODS-ODD-1: who may use more than the list says, and who may say another cost for one record.
      ('usedBeyond',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "useBeyond")')),
      ('workCost',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "setWorkCost")'))) part(name,stands)$b$),
      ('north_star_internal', 'staff_part_waits', $a$    -- LINK-DAYS-1: a customer link that stays open for days.$a$, $b$    -- GOODS-ODD-1: nor refused goods on the lines of an arrival.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareStockCosts").refused')
    -- LINK-DAYS-1: a customer link that stays open for days.$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'GOODS-ODD-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
