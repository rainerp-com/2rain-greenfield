-- MADE-PLAN-1, part 2 (docs/execution/packets/MADE-PLAN-1.md): what a record's parts were planned to cost.
--
-- The design names stages of a record whose lines take stock ("opened"). The move into one keeps, in its own
-- transaction, each part the lines name, how many, and what one cost then: the item's standard cost in the
-- currency its stock is held in or, without one, its average in stock at that moment; an item that never was
-- in stock has its one standard cost. Anything else is not known: it is kept so, and the total is then none. Nothing later changes a plan.
-- Another opening keeps another plan. The FIRST one is what the cost is compared with, for good; a later one is
-- shown beside it with its day and what changed, never in its place.
--
-- Only an item the business keeps in stock is planned, for nothing else can be taken from it: work and services
-- on the lines are kept by name and quantity ("left": "notStocked") and are in neither figure. Where the design names
-- the unit of the lines, one in another unit than its item's own has no known cost ("left": "unit"), and taking it is
-- refused until the line is changed; where it names none, a line counts in the item's own unit, as taking it does.
--
-- Worked out here from the stored rows alone; the caller names a record and nothing else. Read beside what the
-- record really cost, from the closed list of sources of 0288 (parts taken less put back, never what it makes;
-- supplier bills that name it; later costs of those parts), before finished goods take it into stock. What the
-- record makes is in neither side, and an item merged into another stands under the one that stayed. Shown to
-- whoever may see what items cost (0261's rule) and to nobody else. It posts nothing. Hours are not in it.

CREATE TABLE platform.cost_plans (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, plan_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, position bigint GENERATED ALWAYS AS IDENTITY,
  state_id text NOT NULL, kept_at timestamptz NOT NULL,
  -- [{item, quantity, unit: cost of one, currency, scale, minor, from: standard|average}]; without a cost, item and quantity alone;
  -- what is not planned: {item, quantity, measure: the line's own unit, left: notStocked|unit}.
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines)='array'),
  PRIMARY KEY (tenant_id,environment_id,company_id,plan_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies
);
CREATE INDEX cost_plans_record ON platform.cost_plans (tenant_id,environment_id,company_id,entity_id,record_id,position DESC);
ALTER TABLE platform.cost_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.cost_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.cost_plans FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.cost_plans
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- The host of the lines that take stock on this record type, where the design keeps a plan; null without one.
CREATE FUNCTION north_star_internal.cost_plan_host(released uuid,entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT o#>'{lineStock,host}' FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'lifecycle'='active' AND o#>>'{lineStock,host,entity}'=entity AND o#>'{lineStock,host,costPlan}' IS NOT NULL
    ORDER BY o->>'operationId' LIMIT 1
$$;

-- What one of an item costs now, in one currency: `standards` holds its filled standard costs by currency.
CREATE FUNCTION north_star_internal.cost_plan_unit(c uuid,item uuid,standards jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE shelf record; cur text; one numeric; said text; digits smallint; BEGIN
  SELECT * INTO shelf FROM north_star_internal.stock_difference_average(c,item,'00000000-0000-0000-0000-000000000000');
  IF shelf.units>0 AND shelf.minor>=0 AND shelf.cur IS NOT NULL THEN
    cur:=shelf.cur; one:=shelf.minor/power(10::numeric,shelf.digits)/shelf.units; said:='average'; END IF;
  IF cur IS NULL AND (SELECT count(*) FROM jsonb_object_keys(standards))=1 THEN cur:=(SELECT k FROM jsonb_object_keys(standards) k); END IF;
  IF standards ? cur THEN one:=(standards->>cur)::numeric; said:='standard'; END IF;
  SELECT minor_unit INTO digits FROM platform.ledger_currencies WHERE currency_code=cur;
  IF one IS NULL OR digits IS NULL THEN RETURN '{}'; END IF;
  RETURN jsonb_build_object('unit',trim_scale(round(one,18))::text,'currency',cur,'scale',digits,'from',said); END $$;

-- Keeps the plan of one record that stands in a named stage now. Nothing to do elsewhere, or without stock books.
CREATE FUNCTION north_star_internal.cost_plan_keep(released uuid,entity text,record uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); c uuid;
  host jsonb; plan jsonb; head jsonb; line jsonb; item jsonb; state text; state_col text; found jsonb;
  parent_col text; item_col text; needed_col text; unit_col text; policy_col text; base_col text; standards text; BEGIN
  IF t IS NULL OR e IS NULL OR record IS NULL THEN RAISE EXCEPTION 'costPlan.unbound'; END IF;
  host:=north_star_internal.cost_plan_host(released,entity);
  IF host IS NULL THEN RETURN false; END IF;
  plan:=north_star_internal.inventory_stock_plan(t,e,released);
  SELECT x INTO head FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=entity;
  SELECT x INTO line FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=host->>'lineEntity';
  SELECT r#>>'{relationColumn,physicalName}' INTO parent_col FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=host->>'lines';
  SELECT r#>>'{relationColumn,physicalName}',(SELECT x FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=r->>'targetEntityId')
    INTO item_col,item FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=host->>'item';
  SELECT k->>'physicalName' INTO needed_col FROM jsonb_array_elements(line->'columns') k WHERE k->>'canonicalFieldId'=host->>'quantity';
  -- Only the unit the design names; without one a line is in its item's own unit, as Take counts it.
  SELECT k->>'physicalName' INTO unit_col FROM jsonb_array_elements(line->'columns') k WHERE k->>'canonicalFieldId'=host->>'unit';
  SELECT k->>'physicalName' INTO policy_col FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_inventory_policy';
  SELECT k->>'physicalName' INTO base_col FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_base_unit';
  SELECT string_agg(format('%L,i.%I',upper(right(k->>'canonicalFieldId',3)),k->>'physicalName'),',') INTO standards
    FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' ~ ':field[.]item_standard_cost_[a-z]{3}$';
  SELECT x->>'physicalName' INTO state_col FROM (SELECT x FROM jsonb_array_elements(coalesce(head->'derivedStateFields','[]')) x
      WHERE x->>'fieldId'=host#>>'{costPlan,state}' UNION ALL SELECT x FROM jsonb_array_elements(head->'columns') x
      WHERE x->>'canonicalFieldId'=host#>>'{costPlan,state}') s LIMIT 1;
  IF parent_col IS NULL OR item_col IS NULL OR needed_col IS NULL OR state_col IS NULL OR policy_col IS NULL OR base_col IS NULL THEN RAISE EXCEPTION 'costPlan.unavailable'; END IF;
  EXECUTE format('SELECT %I::text,legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',
    state_col,head->>'physicalTableName') INTO state,c USING t,e,record;
  IF state IS NULL OR NOT host#>'{costPlan,states}' ? state THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN false; END IF;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''item'',p.item,''quantity'',trim_scale(p.quantity)::text)||p.cost||
        CASE WHEN p.cost ? ''unit'' THEN jsonb_build_object(''minor'',round(p.quantity*(p.cost->>''unit'')::numeric*power(10::numeric,(p.cost->>''scale'')::integer))::text)
          ELSE ''{}'' END ORDER BY p.item,p.measure),''[]'') FROM (
      SELECT n.item,n.quantity,n.measure,CASE WHEN NOT n.stocked THEN jsonb_strip_nulls(jsonb_build_object(''left'',''notStocked'',''measure'',coalesce(n.measure,n.base)))
          WHEN n.measure IS NOT NULL THEN jsonb_build_object(''left'',''unit'',''measure'',n.measure)
          ELSE north_star_internal.cost_plan_unit($3,n.item,n.standards) END AS cost FROM (
        SELECT l.%1$I AS item,coalesce(i.%8$I::text=$5,false) AS stocked,i.%9$I::text AS base,CASE WHEN lower(%7$s)<>lower(btrim(i.%9$I::text)) THEN %7$s END AS measure,
            coalesce(jsonb_strip_nulls(jsonb_build_object(%5$s)),''{}'') AS standards,sum(l.%2$I) AS quantity
          FROM north_star_module.%3$I l JOIN north_star_module.%6$I i ON (i.tenant_id,i.environment_id,i.record_id)=(l.tenant_id,l.environment_id,l.%1$I)
          WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%4$I)=($1,$2,$3,$4) AND l.archived_at IS NULL
          GROUP BY 1,2,3,4,5 HAVING sum(l.%2$I)>0) n) p',
    item_col,needed_col,line->>'physicalTableName',parent_col,coalesce(standards,''),item->>'physicalTableName',
    CASE WHEN unit_col IS NULL THEN 'NULL::text' ELSE format('nullif(btrim(l.%I::text),'''')',unit_col) END,policy_col,base_col)
    INTO found USING t,e,c,record,split_part(entity,':',1)||':option.item_inventory_policy_stocked';
  INSERT INTO platform.cost_plans(tenant_id,environment_id,company_id,plan_id,entity_id,record_id,state_id,kept_at,lines)
    VALUES (t,e,c,gen_random_uuid(),entity,record,state,statement_timestamp(),found);
  RETURN true; END $$;

-- What a kept plan says now: nothing of what the record makes, and a merged item under the one that stayed.
CREATE FUNCTION north_star_internal.cost_plan_lines(kept jsonb,kinds uuid[],stands jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(l||jsonb_build_object('item',coalesce(stands->>(l->>'item'),l->>'item')) ORDER BY n),'[]')
    FROM jsonb_array_elements(kept) WITH ORDINALITY x(l,n) WHERE (l->>'item')::uuid<>ALL(kinds)
$$;

-- The first plan beside what the record cost so far, and what later openings changed. Null where the design keeps none.
CREATE FUNCTION north_star_internal.cost_plan_read(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  kinds uuid[]:='{}'; route jsonb; plan jsonb; ord record; item jsonb; names jsonb; stands jsonb; ids uuid[]; plans jsonb; BEGIN
  IF north_star_internal.cost_plan_host(released,entity) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN
    RETURN jsonb_build_object('status','noStockBooks'); END IF;
  IF NOT north_star_internal.stock_cost_right(c,released) THEN RETURN jsonb_build_object('status','withheld'); END IF;
  -- What the record makes is no part of it: a finished unit taken on the same record is that sale's cost (0288).
  plan:=north_star_internal.inventory_stock_plan(t,e,released);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v JOIN jsonb_array_elements(plan->'relations') r
    ON r->>'relationId'=v#>>'{block,roles,costObject}' WHERE v#>'{block,gathers}' IS NOT NULL AND r->>'targetEntityId'=entity ORDER BY v->>'operationId' LIMIT 1;
  IF route IS NOT NULL THEN
    SELECT * INTO ord FROM north_star_internal.stock_finish_order(plan,route,c,record);
    -- A record that does not say what it makes leaves nothing out.
    kinds:=coalesce(array_remove(north_star_internal.stock_finish_kinds(c,entity,record,ord.item),NULL),'{}'); END IF;
  -- The caller may read items (0261's rule asks it), so their names are no news.
  SELECT x INTO item FROM jsonb_array_elements(plan->'relations') r JOIN jsonb_array_elements(plan->'entities') x ON x->>'entityId'=r->>'targetEntityId'
    WHERE r->>'relationId'=north_star_internal.cost_plan_host(released,entity)->>'item';
  SELECT coalesce(array_agg(DISTINCT i),'{}') INTO ids FROM (
    SELECT (l->>'item')::uuid AS i FROM platform.cost_plans p CROSS JOIN LATERAL jsonb_array_elements(p.lines) l
      WHERE (p.tenant_id,p.environment_id,p.company_id,p.entity_id,p.record_id)=(t,e,c,entity,record)
    UNION SELECT m.item_id FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,entity,record)) x;
  SELECT coalesce(jsonb_object_agg(i,coalesce(north_star_internal.inventory_merged_into(t,e,plan,item->>'entityId',i),i)),'{}') INTO stands FROM unnest(ids) i;
  -- What it makes, merged into another or named by the one that stayed, is still what it makes.
  kinds:=kinds||ARRAY(SELECT v FROM (SELECT north_star_internal.inventory_merged_into(t,e,plan,item->>'entityId',k) AS v FROM unnest(kinds) k) x WHERE v IS NOT NULL);
  kinds:=kinds||ARRAY(SELECT s.key::uuid FROM jsonb_each_text(stands) s WHERE s.value::uuid=ANY(kinds));
  EXECUTE format('SELECT coalesce(jsonb_object_agg(i.record_id::text,concat_ws('' · '',i.%I,i.%I)),''{}'') FROM north_star_module.%I i
      WHERE (i.tenant_id,i.environment_id)=($1,$2) AND i.record_id<>ALL($4) AND i.record_id IN (SELECT v::uuid FROM jsonb_each_text($3) s(k,v))',
    (SELECT k->>'physicalName' FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_sku'),
    (SELECT k->>'physicalName' FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_name'),
    item->>'physicalTableName') INTO names USING t,e,stands,kinds;
  SELECT coalesce(jsonb_agg(jsonb_build_object('day',north_star_internal.inventory_business_period(t,p.kept_at),'lines',north_star_internal.cost_plan_lines(p.lines,kinds,stands)) ORDER BY p.position),'[]')
    INTO plans FROM platform.cost_plans p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entity_id,p.record_id)=(t,e,c,entity,record);
  RETURN jsonb_build_object('status','available','names',names,
    'plan',plans->0,'later',plans-0,
    'parts',(SELECT coalesce(jsonb_agg(jsonb_build_object('item',x.item_id,'currency',x.currency,'scale',x.digits,'quantity',trim_scale(x.quantity)::text,'minor',x.minor::text) ORDER BY x.item_id,x.currency),'[]') FROM (
      SELECT (stands->>m.item_id::text)::uuid AS item_id,k.currency,max(k.minor_scale) AS digits,-sum(m.quantity_delta) AS quantity,-sum(k.minor_delta) AS minor FROM platform.inventory_movement_facts m
        LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,entity,record)
          AND m.effect IN ('issue','return') AND m.item_id<>ALL(kinds) GROUP BY 1,2) x),
    -- Bills that name the record and later costs of its parts; what finished goods took is still the record's cost.
    'other',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'scale',digits,'minor',minor::text) ORDER BY currency),'[]') FROM (
      SELECT l.currency,max(u.minor_unit) AS digits,sum(l.counted) AS minor FROM north_star_internal.stock_finish_lines(c,entity,record,kinds) l
        JOIN platform.ledger_currencies u ON u.currency_code=l.currency
        WHERE l.source_type<>'northstar.stock:transaction' AND NOT EXISTS (SELECT FROM platform.stock_cost_additions a
          JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(a.tenant_id,a.environment_id,a.entry_id)
          WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,c) AND a.split='gathered' AND x.entry_number=l.entry_number AND x.company_id=c)
        GROUP BY 1 HAVING sum(l.counted)<>0) y),
    'notCounted',north_star_internal.stock_finish_other(c,entity,record,kinds)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.cost_plan_host(uuid,text),north_star_internal.cost_plan_unit(uuid,uuid,jsonb),
    north_star_internal.cost_plan_lines(jsonb,uuid[],jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.cost_plan_keep(uuid,text,uuid) FROM PUBLIC,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.cost_plan_read(uuid,text,uuid,uuid) FROM PUBLIC,north_star_runtime;
-- Kept by the application's own login right after the move, in its transaction; read beside the record's profit and loss.
GRANT EXECUTE ON FUNCTION north_star_internal.cost_plan_keep(uuid,text,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.cost_plan_read(uuid,text,uuid,uuid) TO north_star_module_runtime;
