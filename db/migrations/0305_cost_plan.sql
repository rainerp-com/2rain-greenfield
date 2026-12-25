-- MADE-PLAN-1, part 2 (docs/execution/packets/MADE-PLAN-1.md): what a record's parts were planned to cost.
--
-- The design names stages of a record whose lines take stock ("opened"). The move into one keeps, in its own
-- transaction, each part the lines name, how many, and what one cost then: the item's standard cost in the
-- currency its stock is held in or, without one, its average in stock at that moment; an item that never was
-- in stock has its one standard cost. Anything else is not known: it is kept so, and the total is then none. Nothing later changes a plan:
-- another opening keeps another, and the newest one is shown.
--
-- Worked out here from the stored rows alone; the caller names a record and nothing else. Read beside what the
-- record really cost, from the closed list of sources of 0288 (parts taken less put back, never what it makes;
-- supplier bills that name it; later costs of those parts), before finished goods take it into stock. Shown to
-- whoever may see what items cost (0261's rule) and to nobody else. It posts nothing. Hours are not in it.

CREATE TABLE platform.cost_plans (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, plan_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, position bigint GENERATED ALWAYS AS IDENTITY,
  state_id text NOT NULL, kept_at timestamptz NOT NULL,
  -- [{item, quantity, unit: cost of one, currency, scale, minor, from: standard|average}]; without a cost, item and quantity alone.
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
  parent_col text; item_col text; needed_col text; standards text; BEGIN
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
  SELECT string_agg(format('%L,i.%I',upper(right(k->>'canonicalFieldId',3)),k->>'physicalName'),',') INTO standards
    FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' ~ ':field[.]item_standard_cost_[a-z]{3}$';
  SELECT x->>'physicalName' INTO state_col FROM (SELECT x FROM jsonb_array_elements(coalesce(head->'derivedStateFields','[]')) x
      WHERE x->>'fieldId'=host#>>'{costPlan,state}' UNION ALL SELECT x FROM jsonb_array_elements(head->'columns') x
      WHERE x->>'canonicalFieldId'=host#>>'{costPlan,state}') s LIMIT 1;
  IF parent_col IS NULL OR item_col IS NULL OR needed_col IS NULL OR state_col IS NULL THEN RAISE EXCEPTION 'costPlan.unavailable'; END IF;
  EXECUTE format('SELECT %I::text,legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',
    state_col,head->>'physicalTableName') INTO state,c USING t,e,record;
  IF state IS NULL OR NOT host#>'{costPlan,states}' ? state THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN false; END IF;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''item'',p.item,''quantity'',trim_scale(p.quantity)::text)||p.cost||
        CASE WHEN p.cost ? ''unit'' THEN jsonb_build_object(''minor'',round(p.quantity*(p.cost->>''unit'')::numeric*power(10::numeric,(p.cost->>''scale'')::integer))::text)
          ELSE ''{}'' END ORDER BY p.item),''[]'') FROM (
      SELECT n.*,north_star_internal.cost_plan_unit($3,n.item,coalesce((SELECT jsonb_strip_nulls(jsonb_build_object(%5$s)) FROM north_star_module.%6$I i
          WHERE (i.tenant_id,i.environment_id,i.record_id)=($1,$2,n.item)),''{}'')) AS cost FROM (
        SELECT l.%1$I AS item,sum(l.%2$I) AS quantity
          FROM north_star_module.%3$I l WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%4$I)=($1,$2,$3,$4) AND l.archived_at IS NULL
            AND l.%1$I IS NOT NULL GROUP BY 1 HAVING sum(l.%2$I)>0) n) p',
    item_col,needed_col,line->>'physicalTableName',parent_col,coalesce(standards,''),item->>'physicalTableName') INTO found USING t,e,c,record;
  INSERT INTO platform.cost_plans(tenant_id,environment_id,company_id,plan_id,entity_id,record_id,state_id,kept_at,lines)
    VALUES (t,e,c,gen_random_uuid(),entity,record,state,statement_timestamp(),found);
  RETURN true; END $$;

-- The plan beside what the record cost so far. Null where the design keeps none.
CREATE FUNCTION north_star_internal.cost_plan_read(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  kept platform.cost_plans; kinds uuid[]:='{}'; route jsonb; plan jsonb; ord record; item jsonb; names jsonb; BEGIN
  IF north_star_internal.cost_plan_host(released,entity) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN
    RETURN jsonb_build_object('status','noStockBooks'); END IF;
  IF NOT north_star_internal.stock_cost_right(c,released) THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT * INTO kept FROM platform.cost_plans p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entity_id,p.record_id)=(t,e,c,entity,record)
    ORDER BY p.position DESC LIMIT 1;
  -- What the record makes is no part of it: a finished unit taken on the same record is that sale's cost (0288).
  plan:=north_star_internal.inventory_stock_plan(t,e,released);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v JOIN jsonb_array_elements(plan->'relations') r
    ON r->>'relationId'=v#>>'{block,roles,costObject}' WHERE v#>'{block,gathers}' IS NOT NULL AND r->>'targetEntityId'=entity ORDER BY v->>'operationId' LIMIT 1;
  IF route IS NOT NULL THEN
    SELECT * INTO ord FROM north_star_internal.stock_finish_order(plan,route,c,record);
    kinds:=coalesce(north_star_internal.stock_finish_kinds(c,entity,record,ord.item),'{}'); END IF;
  -- The caller may read items (0261's rule asks it), so their names are no news.
  SELECT x INTO item FROM jsonb_array_elements(plan->'relations') r JOIN jsonb_array_elements(plan->'entities') x ON x->>'entityId'=r->>'targetEntityId'
    WHERE r->>'relationId'=north_star_internal.cost_plan_host(released,entity)->>'item';
  EXECUTE format('SELECT coalesce(jsonb_object_agg(i.record_id::text,concat_ws('' · '',i.%I,i.%I)),''{}'') FROM north_star_module.%I i
      WHERE (i.tenant_id,i.environment_id)=($1,$2) AND i.record_id IN (SELECT (l->>''item'')::uuid FROM jsonb_array_elements($3) l UNION
        SELECT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=($1,$2,$4,$5,$6))',
    (SELECT k->>'physicalName' FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_sku'),
    (SELECT k->>'physicalName' FROM jsonb_array_elements(item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item_name'),
    item->>'physicalTableName') INTO names USING t,e,coalesce(kept.lines,'[]'),c,entity,record;
  RETURN jsonb_build_object('status','available','names',names,
    'plan',CASE WHEN kept.plan_id IS NOT NULL THEN jsonb_build_object('keptAt',kept.kept_at,'lines',kept.lines) END,
    'parts',(SELECT coalesce(jsonb_agg(jsonb_build_object('item',x.item_id,'currency',x.currency,'scale',x.digits,'quantity',trim_scale(x.quantity)::text,'minor',x.minor::text) ORDER BY x.item_id,x.currency),'[]') FROM (
      SELECT m.item_id,k.currency,max(k.minor_scale) AS digits,-sum(m.quantity_delta) AS quantity,-sum(k.minor_delta) AS minor FROM platform.inventory_movement_facts m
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

REVOKE ALL ON FUNCTION north_star_internal.cost_plan_host(uuid,text),north_star_internal.cost_plan_unit(uuid,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.cost_plan_keep(uuid,text,uuid) FROM PUBLIC,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.cost_plan_read(uuid,text,uuid,uuid) FROM PUBLIC,north_star_runtime;
-- Kept by the application's own login right after the move, in its transaction; read beside the record's profit and loss.
GRANT EXECUTE ON FUNCTION north_star_internal.cost_plan_keep(uuid,text,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.cost_plan_read(uuid,text,uuid,uuid) TO north_star_module_runtime;
