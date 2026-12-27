-- NUMBERS-MANY-1. Several units with their own numbers, or several lots, go into stock in one press.
--
-- A finish (0288) could hold one line. It may hold up to 200 now, of the one item its record makes: all or none.
-- What the goods take of the record's cost is worked out once for all of them, by the same plan as before, and
-- shared to the cent. ONE entry stands for the press, as it always did: the ledger admits one entry of one claim in
-- a press, and that rule stays. Below the entry every line has a cost fact of its own (as the lines of one bill
-- have since 0348), so each line is taken out again by itself: all lines of the entry together are its exact
-- mirror, and a part of them is an entry over exactly the cents those lines took, account by account.
--
-- No new table, account, ledger role, right or grant to a person. Restated whole from their last texts:
-- inventory_gathered_movements, stock_book_document, stock_finish_unbook, stock_books_reconcile (0288),
-- stock_finish_undo_plan (0299), stock_finish_review, stock_finish_book (0330), stock_finish_lines (0348).

ALTER TABLE platform.stock_finishes DROP CONSTRAINT stock_finishes_tenant_id_environment_id_company_id_transact_key;
CREATE INDEX stock_finishes_transaction ON platform.stock_finishes (tenant_id,environment_id,company_id,transaction_id);

-- `goods_id`: the received line a gathered cost stands on; the lines of one finish share its one entry.
ALTER TABLE platform.stock_cost_additions ADD COLUMN goods_id uuid,
  DROP CONSTRAINT stock_cost_additions_invocation_once, DROP CONSTRAINT stock_cost_additions_entry_once,
  ADD CONSTRAINT stock_cost_additions_goods_check CHECK (goods_id IS NULL OR split='gathered'),
  ADD CONSTRAINT stock_cost_additions_invocation_once UNIQUE NULLS NOT DISTINCT (invocation_id,bill_line_id,goods_id),
  ADD CONSTRAINT stock_cost_additions_entry_once UNIQUE NULLS NOT DISTINCT (tenant_id,environment_id,entry_id,bill_line_id,goods_id);

-- What each line takes of what each account gives. Every account gives its whole share: each line the part of its
-- quantity, rounded down, and the cents left over one by one to the first lines, going on with the next account
-- where the last one stopped. So lines of one quantity differ by one cent at most, and the first ones have it.
-- The first ones are the first in the order of their numbers (F-2 before F-10).
CREATE FUNCTION north_star_internal.stock_finish_parts(lines jsonb,shares numeric[]) RETURNS TABLE(n bigint,id text,amount numeric,cells numeric[])
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH l AS (SELECT x->>'id' AS id,(x->>'quantity')::numeric AS weight,row_number() OVER (ORDER BY length(x->>'trackingNumber') NULLS FIRST,
      (x->>'trackingNumber') COLLATE "C",(x->>'id') COLLATE "C") AS n FROM jsonb_array_elements(lines) x),
  whole AS (SELECT sum(weight) AS weight,count(*) AS n FROM l),
  floors AS (SELECT l.n,l.id,s.k,s.v,w.n AS many,div(s.v*l.weight,w.weight)-CASE WHEN mod(s.v*l.weight,w.weight)<0 THEN 1 ELSE 0 END AS base
    FROM l CROSS JOIN whole w CROSS JOIN unnest(shares) WITH ORDINALITY s(v,k)),
  rest AS (SELECT k,cents,sum(cents) OVER (ORDER BY k)-cents AS before FROM (SELECT f.k,max(f.v)-sum(f.base) AS cents FROM floors f GROUP BY f.k) x),
  cell AS (SELECT f.n,f.id,f.k,f.base+CASE WHEN mod(f.n-1-mod(r.before,f.many)+f.many,f.many)<r.cents THEN 1 ELSE 0 END AS minor FROM floors f JOIN rest r USING (k))
  SELECT c.n,c.id,sum(c.minor),array_agg(c.minor ORDER BY c.k) FROM cell c GROUP BY 1,2 ORDER BY 1
$$;

-- 0288 whole, for several lines.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_gathered_movements(a platform.inventory_document_grants,tx uuid,facts jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; child jsonb; cost jsonb; reversal_column text; parent_col text; quantity_col text;
  many integer:=jsonb_array_length(facts); line jsonb; matched bigint; stored bigint; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v9' OR route#>>'{block,effect}' IS DISTINCT FROM 'receive'
    OR many NOT BETWEEN 1 AND 200 OR jsonb_array_length(a.reviewed->'lines')<>many
    OR EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ?| ARRAY['unitCost','currency','originalMovementId'])
    -- One item, in its one unit, made on one record: the cost is worked out for them together.
    OR (SELECT (count(DISTINCT l->>'id'),count(DISTINCT (l->>'itemId',l->>'unitId',l->>'costId'))) FROM jsonb_array_elements(a.reviewed->'lines') l) IS DISTINCT FROM (many::bigint,1::bigint)
    OR a.reviewed ?| ARRAY['originalRecord','originalTransaction','partReturn','custody','sendBack','takeBack','merge'] OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
    OR NOT a.reviewed ?& ARRAY['costDigest','figuresDigest','gathered'] OR NOT a.reviewed @> '{"stockJournal":true}'
    OR a.book_plan IS NULL OR encode(sha256(convert_to(a.book_plan,'UTF8')),'hex') IS DISTINCT FROM a.reviewed->>'figuresDigest'
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) f WHERE f ? 'cost_plan' AND f->>'cost_plan' IS DISTINCT FROM a.book_plan)
    OR (SELECT count(*) FROM jsonb_object_keys(a.book_plan::jsonb))<>many
    THEN RETURN false; END IF;
  -- Known, whole and worth nothing: the cost is put on it afterwards, in the same transaction.
  FOR line IN SELECT l FROM jsonb_array_elements(a.reviewed->'lines') l LOOP
    cost:=a.book_plan::jsonb->(line->>'id');
    IF cost->>'disposition' IS DISTINCT FROM 'complete' OR cost->'coverageReason' IS DISTINCT FROM 'null'::jsonb OR cost->'unvaluedQuantityDelta' IS DISTINCT FROM '{"n":"0","d":"1"}'::jsonb
      OR jsonb_array_length(cost->'components') IS DISTINCT FROM 1 OR (cost#>>'{components,0,minorDelta}')::numeric IS DISTINCT FROM 0
      OR (cost#>>'{components,0,valueDelta,n}')::numeric IS DISTINCT FROM 0 OR (cost#>>'{components,0,unitCost,n}')::numeric IS DISTINCT FROM 0
      OR (cost#>>'{components,0,coveredQuantityDelta,n}')::numeric IS DISTINCT FROM (line->>'quantity')::numeric*(cost#>>'{components,0,coveredQuantityDelta,d}')::numeric
      THEN RETURN false; END IF; END LOOP;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=route#>>'{block,roles,costObject}' AND r->>'ownership'='reference'
      AND r->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity') AND r->>'targetEntityId'=a.reviewed->>'costEntity') THEN RETURN false; END IF;
  SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent_col FROM jsonb_array_elements(plan->'relations') r
    WHERE r->>'relationId'=route#>>'{block,lines,relation}' AND r->>'ownership'='parentScopedChild'
      AND r->>'sourceEntityId'=a.reviewed->>'lineEntity' AND r->>'targetEntityId'=a.source_entity_id;
  SELECT x INTO STRICT child FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=a.reviewed->>'lineEntity';
  SELECT k->>'physicalName' INTO STRICT quantity_col FROM jsonb_array_elements(child->'columns') k WHERE k->>'canonicalFieldId'=route#>>'{block,roles,quantity}';
  -- Every live line of the document is one of these, as it was read.
  EXECUTE format('SELECT count(*) FILTER (WHERE EXISTS (SELECT FROM jsonb_array_elements($5) x
      WHERE l.record_id::text=x->>''id'' AND l.revision::text=x->>''revision'' AND l.%I=(x->>''quantity'')::numeric)),count(*) FROM north_star_module.%I l
    WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',quantity_col,child->>'physicalTableName',parent_col)
    INTO matched,stored USING a.tenant_id,a.environment_id,a.company_id,a.source_record_id,a.reviewed->'lines';
  IF matched<>many OR stored<>many THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I IS NULL AND x.reversal_of_movement_id IS NULL
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,plan#>>'{documentStock,members,movement,receive}';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=many AND stored=many; END $$;

-- 0288 whole; every line of the receipt is in the currency its cost was frozen in.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF a.reviewed ?| ARRAY['sendBack','takeBack'] THEN
    -- Finished goods leave with their cost taken off first; without that mark they are refused.
    IF EXISTS (SELECT FROM platform.stock_finishes f WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id::text)=
        (a.tenant_id,a.environment_id,a.company_id,a.reviewed->>'originalTransaction')) THEN PERFORM north_star_internal.stock_finish_unbook(a);
    ELSIF a.reviewed ? 'gathered' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    PERFORM north_star_internal.stock_book_document_v8(a); RETURN; END IF;
  IF NOT a.reviewed ? 'gathered' THEN PERFORM north_star_internal.stock_book_document_v8(a); RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(a.tenant_id,a.environment_id,a.company_id)) THEN
    RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  -- The receipt itself, at nothing: its lines state no price, so the currency is the one its cost was frozen in.
  a.reviewed:=jsonb_set(a.reviewed,'{lines}',(SELECT jsonb_agg(l||jsonb_build_object('currency',a.book_plan::jsonb#>ARRAY[l->>'id','components','0','currency']) ORDER BY n)
    FROM jsonb_array_elements(a.reviewed->'lines') WITH ORDINALITY x(l,n)));
  PERFORM north_star_internal.stock_book_document_v8(a);
  PERFORM north_star_internal.stock_finish_book(a); END $$;

-- 0348 whole; the lines of one finish share its entry, and the entry counts once.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_lines(c uuid,entity text,record uuid,made uuid[])
RETURNS TABLE(entry_number bigint,source_type text,source_id uuid,day date,account_id uuid,role_id text,code text,label text,members jsonb,currency text,net numeric,counted numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH named AS (SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.source_type_id,x.record_id,x.reason_code,l.account_id,l.role_id,a.account_code,a.label,
      s.members,l.currency_code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
    FROM platform.ledger_dimension_sets s
    JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)=(s.tenant_id,s.environment_id,s.company_id,s.set_id)
    JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(l.tenant_id,l.environment_id,l.entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record::text))
      AND l.role_id=a.kind_role_id AND a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.expense','northstar.ledger:role.other_expense')
      AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id))
    GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12)
  SELECT n.entry_number,n.source_type_id,n.record_id,n.day,n.account_id,n.role_id,n.account_code,n.label,n.members,n.currency_code,n.net,CASE
      WHEN n.source_type_id='northstar.stock:transaction' THEN coalesce((SELECT -sum(k.minor_delta) FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,k.currency)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.record_id,entity,record,n.currency_code)
            -- One slip can hold lines of several marks: each counts the goods of its own.
            AND coalesce(north_star_internal.stock_mark(c,m.movement_id),'[]')=coalesce(north_star_internal.ledger_dimension_split(n.members)->'dimensions','[]')
            AND m.effect IN ('issue','return') AND m.item_id<>ALL(made)),0)
      WHEN d.addition_id IS NOT NULL THEN CASE WHEN d.split='gathered' OR n.role_id<>'northstar.ledger:role.cost_of_sales' OR NOT EXISTS (
          SELECT FROM platform.stock_cost_shares h WHERE (h.tenant_id,h.environment_id,h.company_id,h.addition_id)=(d.tenant_id,d.environment_id,d.company_id,d.addition_id)
            AND h.item_id=ANY(made)) THEN n.net ELSE 0 END
      WHEN n.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b WHERE (b.tenant_id,b.environment_id,b.company_id,b.entry_id,b.split)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'bill')) THEN n.net-coalesce((SELECT sum((g->>'amount')::numeric)
          FROM platform.stock_cost_additions b JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id) CROSS JOIN LATERAL jsonb_array_elements(b.gone) g
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.entry_id,b.split)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'bill')
            AND h.item_id=ANY(made) AND (g->>'entity',g->>'record')=(entity,record::text)
            AND coalesce(g->'dimensions','[]')=coalesce(north_star_internal.ledger_dimension_split(n.members)->'dimensions','[]')),0)
      WHEN n.reason_code IN ('openItem.issue','openItem.void') AND EXISTS (SELECT FROM platform.ledger_lines p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entry_id,p.role_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'northstar.ledger:role.payable')) THEN n.net
      ELSE 0 END
    FROM named n LEFT JOIN LATERAL (SELECT x.* FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id) AND x.split<>'bill' ORDER BY x.addition_id LIMIT 1) d ON true
$$;

-- 0288 whole: the sources of the lines of a finish add up to each line, and together they are what its entry wrote.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH ours AS (SELECT a.* FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND a.split='gathered'),
  sources AS (SELECT a.entry_id,s.account_id,sum(s.amount_minor) AS amount FROM ours a JOIN platform.stock_finish_sources s USING (tenant_id,environment_id,company_id,addition_id) GROUP BY 1,2),
  lines AS (SELECT l.entry_id,l.account_id,sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) AS amount FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND l.entry_id IN (SELECT entry_id FROM ours) AND l.dimension_set_id IS NOT NULL GROUP BY 1,2),
  apart AS (SELECT entry_id FROM sources s FULL JOIN lines l USING (entry_id,account_id) WHERE coalesce(s.amount,0)<>coalesce(l.amount,0)),
  wrong AS (SELECT a.currency_code AS code,(array_agg(h.movement_id ORDER BY h.movement_id))[1] AS movement
    FROM ours a JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id)
    WHERE a.entry_id IN (SELECT entry_id FROM apart) OR a.amount_minor IS DISTINCT FROM (SELECT sum(s.amount_minor) FROM platform.stock_finish_sources s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.addition_id)) GROUP BY 1)
  SELECT r.currency_code,r.fact_minor,r.asset_minor,r.held_minor,r.entitlement_minor,r.clearing_minor,coalesce(r.first_movement,w.movement),r.difference
    FROM north_star_internal.stock_books_reconcile_additions(c) r LEFT JOIN wrong w ON w.code=r.currency_code ORDER BY r.currency_code
$$;

-- 0299's plan for one line, now for some or all lines of one finish: every one of them whole.
DROP FUNCTION north_star_internal.stock_finish_undo_plan(uuid,uuid,numeric,date,uuid);
CREATE FUNCTION north_star_internal.stock_finish_undo_plan(c uuid,original uuid,lines jsonb,day date,own uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); goods uuid[]; costs uuid[]; f platform.stock_finishes;
  a platform.stock_cost_additions; part numeric; total bigint; books platform.ledger_companies; earliest date; whole uuid; plan jsonb; BEGIN
  SELECT * INTO f FROM platform.stock_finishes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original) ORDER BY x.movement_id LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT array_agg(x.movement_id ORDER BY x.movement_id),coalesce(array_agg(x.addition_id ORDER BY x.addition_id) FILTER (WHERE x.addition_id IS NOT NULL),'{}'),
      min(x.quantity) FILTER (WHERE x.quantity IS DISTINCT FROM (l->>'quantity')::numeric) INTO goods,costs,part
    FROM platform.stock_finishes x JOIN jsonb_array_elements(lines) l ON l->>'movement'=x.movement_id::text
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original);
  IF coalesce(cardinality(goods),0)=0 OR cardinality(goods)<>jsonb_array_length(lines) THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  IF part IS NOT NULL THEN
    IF (SELECT count(*) FROM platform.stock_finishes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original))>1 THEN
      RAISE EXCEPTION 'stockFinish.undoWholeLine: %',trim_scale(part); END IF;
    RAISE EXCEPTION 'stockFinish.undoWhole: %',trim_scale(part); END IF;
  -- Goods of this item that went elsewhere since and are not back, for instance out on hire: which of them are
  -- these is not known, so the undo would take somebody else's from the shelf.
  IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id,m.location_id,m.effective_at,m.recorded_at FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(goods)) o
      WHERE (SELECT sum(m.quantity_delta) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id,m.location_id)=(t,e,c,o.item_id,o.location_id)
          AND m.effect IN ('transferIn','transferOut') AND (m.effective_at,m.recorded_at)>(o.effective_at,o.recorded_at))<0) THEN RAISE EXCEPTION 'stockFinish.movedSince'; END IF;
  IF EXISTS (SELECT FROM unnest(costs) x WHERE NOT north_star_internal.stock_cost_standing(c,x)) THEN RAISE EXCEPTION 'stockFinish.undone'; END IF;
  -- A cost put on these goods later would stay behind on other goods of the item.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.movement_id=ANY(goods)
      AND s.addition_id<>ALL(costs) AND north_star_internal.stock_cost_standing(c,s.addition_id)) THEN RAISE EXCEPTION 'stockFinish.costAdded'; END IF;
  IF cardinality(costs)>0 THEN
    SELECT * INTO STRICT a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id)=(t,e,c,costs[1]);
    SELECT sum(x.amount_minor) INTO total FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.addition_id=ANY(costs);
    -- The cents went along with a merge, or with stock that left since.
    IF EXISTS (SELECT FROM (SELECT DISTINCT s.item_id,s.effective_at,s.recorded_at FROM platform.stock_cost_shares s
          WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(costs)) s
        JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,s.item_id)
        WHERE m.effect='mergeOut' AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.merged'; END IF;
    IF EXISTS (SELECT FROM (SELECT DISTINCT s.item_id,s.effective_at,s.recorded_at FROM platform.stock_cost_shares s
          WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(costs)) s
        JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,s.item_id)
        WHERE m.transaction_id IS DISTINCT FROM own
          AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0
          AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
          AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
            WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
      RAISE EXCEPTION 'stockFinish.stockLeft'; END IF;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,f.item_id) AND m.transaction_id IS DISTINCT FROM own AND m.effect NOT IN ('transferIn','transferOut')
          AND (m.disposition<>'complete' OR o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
    -- Not before the day it went in, nor before the day the last goods that took a part were back in the books.
    SELECT greatest(a.accounting_date,max(b.day)) INTO earliest FROM (SELECT DISTINCT s.item_id,s.effective_at,s.recorded_at FROM platform.stock_cost_shares s
          WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(costs)) s
      CROSS JOIN LATERAL north_star_internal.stock_cost_booked(c,s.item_id) b
      WHERE b.reverses IS NOT NULL AND b.reverses<>ALL(goods) AND (b.effective_at,b.recorded_at)>(s.effective_at,s.recorded_at);
    IF day<earliest THEN RAISE EXCEPTION 'stockFinish.undoEarlier: %',earliest; END IF;
    IF north_star_internal.stock_cost_lowest(c,f.item_id,day)<total THEN RAISE EXCEPTION 'stockFinish.undoLeavesLess'; END IF;
    -- All that the entry holds: then its exact mirror takes it back.
    IF NOT EXISTS (SELECT FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=(t,e,c,a.entry_id) AND x.addition_id<>ALL(costs)) THEN
      whole:=a.entry_id; END IF; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('act','undo','company',c,'entity',f.order_entity_id,'record',f.order_record_id,'item',f.item_id,
    'quantity',(SELECT trim_scale(sum((l->>'quantity')::numeric))::text FROM jsonb_array_elements(lines) l),
    'additions',(SELECT coalesce(jsonb_agg(jsonb_build_object('addition',x.addition_id,'movement',x.movement_id,'amount',y.amount_minor::text) ORDER BY x.movement_id),'[]')
      FROM platform.stock_finishes x JOIN platform.stock_cost_additions y USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.movement_id=ANY(goods)),
    'entry',a.entry_id,'whole',whole,'currency',a.currency_code,'scale',a.minor_scale,'amount',coalesce(total,0)::text,'date',day,
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'label',label,'share',share::text) ORDER BY at),'[]') FROM (
      SELECT k.account_code AS code,k.label,sum(s.amount_minor) AS share,min(s.position) AS at FROM platform.stock_finish_sources s
        JOIN platform.ledger_accounts k USING (tenant_id,environment_id,company_id,account_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(costs) GROUP BY k.account_code,k.label,s.members) x WHERE share<>0));
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0330's question of the review and of the locked re-read, asked with the lines; it answers what each of them takes.
DROP FUNCTION north_star_internal.stock_finish_review(text,uuid,uuid,uuid,uuid,uuid,uuid,numeric,timestamptz);
CREATE FUNCTION north_star_internal.stock_finish_review(operation text,c uuid,released uuid,original uuid,document uuid,record uuid,made uuid,lines jsonb,at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ DECLARE plan jsonb; BEGIN
  IF north_star_internal.inventory_valued_route(operation,c,released) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,released,north_star_internal.stock_finish_of(released,operation)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  IF original IS NOT NULL THEN RETURN north_star_internal.stock_finish_undo_plan(c,original,lines,north_star_internal.ledger_business_day(c,at),NULL)-'entry'; END IF;
  plan:=north_star_internal.stock_finish_plan(released,operation,c,record,made,(SELECT sum((l->>'quantity')::numeric) FROM jsonb_array_elements(lines) l),north_star_internal.stock_finish_used(released,operation,c,document),
    north_star_internal.ledger_business_day(c,at))-'legs';
  -- The names stand beside what the digest covers, never in it: they depend on who reads.
  IF jsonb_path_exists(plan,'$.accounts[*].dimensions') THEN plan:=jsonb_set(plan,'{accounts}',(SELECT jsonb_agg((a-'dimensions')||CASE WHEN a ? 'dimensions'
    THEN jsonb_build_object('for',north_star_internal.stock_mark_names(c,released,a->'dimensions')) ELSE '{}'::jsonb END ORDER BY n)
    FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY x(a,n))); END IF;
  -- What each line takes follows from the lines and the plan, and both are what the yes names.
  RETURN plan||jsonb_build_object('parts',(SELECT jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount::text) ORDER BY p.n)
    FROM north_star_internal.stock_finish_parts(lines,ARRAY(SELECT (x->>'share')::numeric FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY y(x,k) ORDER BY k)) p)); END $$;

-- 0330 whole, for several lines: one entry, and for each line its own cost, sources and finish.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_book(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; m platform.inventory_movement_facts; goods numeric; plan jsonb; own jsonb; line record; place record;
  press uuid:=gen_random_uuid(); id uuid; entry uuid; at timestamptz; BEGIN
  -- Any of them: the document's own comparison let one item, made on one record at one moment, through.
  SELECT * INTO STRICT m FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id) ORDER BY x.movement_id LIMIT 1;
  SELECT CASE WHEN min(x.quantity_delta)>0 AND count(DISTINCT (x.item_id,x.cost_object_entity_id,x.cost_object_record_id,x.effective_at))=1 THEN sum(x.quantity_delta) END INTO goods
    FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id);
  IF goods IS NULL OR (SELECT y.disposition FROM platform.stock_accounting_outcomes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=
      (t,e,c,a.transaction_id)) IS DISTINCT FROM 'zeroValue' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,a.operation_id) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_plan(a.release_id,a.operation_id,c,m.cost_object_record_id,m.item_id,goods,
    north_star_internal.stock_finish_used(a.release_id,a.operation_id,c,a.source_record_id),north_star_internal.ledger_business_day(c,m.effective_at));
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  -- What the record's accounts give, in the plan's order; the first leg is stock itself.
  own:=coalesce((SELECT jsonb_agg(l ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n) WHERE n>1),'[]');
  IF plan->>'amount'<>'0' THEN
    entry:=north_star_internal.stock_cost_journal(a.release_id,c,press,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.finished',
      jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id)));
    SELECT p.effective_at,p.recorded_at INTO STRICT place FROM north_star_internal.stock_cost_place(c,m.item_id) p; END IF;
  FOR line IN SELECT p.id,p.amount,p.cells,x.movement_id,x.quantity_delta FROM platform.inventory_movement_facts x
      LEFT JOIN north_star_internal.stock_finish_parts(a.reviewed->'lines',ARRAY(SELECT CASE l->>'side' WHEN 'C' THEN 1 ELSE -1 END*(l->>'amount')::numeric
        FROM jsonb_array_elements(own) WITH ORDINALITY y(l,k) ORDER BY k)) p ON p.id=x.source_line_id::text
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id) ORDER BY p.n,x.movement_id LOOP
    id:=NULL;
    IF plan->>'amount'<>'0' THEN
      -- A line whose cents of several accounts cancel out, or are less than nothing, has no cost that can stand on it.
      IF line.amount IS NULL OR line.amount<0 OR (line.amount=0 AND 0<>ANY(line.cells)) THEN RAISE EXCEPTION 'stockFinish.noShare'; END IF;
      IF line.amount>0 THEN
        -- The first line's cost has the name the entry has.
        id:=coalesce(press,gen_random_uuid()); press:=NULL;
        INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
            source_record_id,currency_code,minor_scale,amount_minor,split,goods_id,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
          VALUES(t,e,c,id,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
            line.amount::bigint,'gathered',line.movement_id,entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
        INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
          VALUES(t,e,c,id,line.movement_id,m.item_id,line.amount::bigint,line.amount::bigint,place.effective_at,greatest(at,place.recorded_at));
        INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor)
          SELECT t,e,c,id,k,(l->>'accountId')::uuid,l->>'roleId',north_star_internal.ledger_dimension_join(l->'costObject',l->'dimensions'),line.cells[k]::bigint
            FROM jsonb_array_elements(own) WITH ORDINALITY x(l,k) WHERE line.cells[k]<>0; END IF; END IF;
    INSERT INTO platform.stock_finishes(tenant_id,environment_id,company_id,movement_id,transaction_id,order_entity_id,order_record_id,item_id,quantity,planned,addition_id,recorded_at)
      VALUES(t,e,c,line.movement_id,a.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,line.quantity_delta,(plan->>'planned')::numeric,id,at); END LOOP; END $$;

-- 0288's mirror, for some or all lines of a finish, before the goods leave the books: they then leave at the nothing they came in at.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_unbook(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; plan jsonb; legs jsonb; place record; one record; press uuid:=gen_random_uuid(); id uuid; entry uuid; at timestamptz; BEGIN
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,north_star_internal.stock_finish_of(a.release_id,a.operation_id)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_undo_plan(c,(a.reviewed->>'originalTransaction')::uuid,
    (SELECT jsonb_agg(jsonb_build_object('movement',m.reversal_of_movement_id,'quantity',(-m.quantity_delta)::text)) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id)),
    north_star_internal.ledger_business_day(c,(a.reviewed->>'effectiveAt')::timestamptz),a.transaction_id);
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  IF plan->'additions'='[]' THEN RETURN; END IF;
  IF plan->>'whole' IS NOT NULL THEN
    -- The legs exactly as the writer mirrors them, for the claim's digest.
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
        CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,(plan->>'whole')::uuid);
  ELSE
    -- A part of the entry: stock gives exactly the cents these lines took, each account gets its own back.
    SELECT jsonb_build_array(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'side','C','amount',(plan->>'amount')::bigint)) INTO STRICT legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,(plan->>'entry')::uuid) AND l.dimension_set_id IS NULL;
    SELECT legs||jsonb_agg(jsonb_build_object('accountId',x.account_id,'roleId',x.role_id,'side',CASE WHEN x.minor>0 THEN 'D' ELSE 'C' END,'amount',abs(x.minor)::bigint)
        ||north_star_internal.ledger_dimension_split(x.members) ORDER BY x.at) INTO legs FROM (
      SELECT s.account_id,s.role_id,s.members,sum(s.amount_minor) AS minor,min(s.position) AS at FROM platform.stock_finish_sources s
        JOIN jsonb_array_elements(plan->'additions') y ON y->>'addition'=s.addition_id::text
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) GROUP BY 1,2,3) x WHERE x.minor<>0; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(a.release_id,c,press,plan->>'currency',(plan->>'date')::date,legs,(plan->>'whole')::uuid,'stock.finishUndone',
    CASE WHEN plan->>'whole' IS NULL THEN jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',plan->'entity','recordId',plan->'record')) END);
  -- The cost goes out before the goods do: a moment without goods and with a value locks the item for good. Its place
  -- is right before this undo's own goods, and after everything else of the item: a fact in that very millisecond counts too.
  SELECT m.item_id,m.effective_at,m.recorded_at-interval '1 millisecond' AS recorded_at INTO STRICT place FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id) ORDER BY m.effective_at,m.recorded_at LIMIT 1;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,place.item_id)
        AND m.transaction_id<>a.transaction_id AND (m.effective_at,m.recorded_at)>=(place.effective_at,place.recorded_at))
    OR EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(t,e,c,place.item_id)
        AND (s.effective_at,s.recorded_at)>=(place.effective_at,place.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.undoMoment'; END IF;
  FOR one IN SELECT (y->>'addition')::uuid AS undoes,(y->>'movement')::uuid AS movement,(y->>'amount')::bigint AS amount FROM jsonb_array_elements(plan->'additions') WITH ORDINALITY x(y,n) ORDER BY n LOOP
    id:=coalesce(press,gen_random_uuid()); press:=NULL;
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,
        source_record_id,currency_code,minor_scale,amount_minor,split,goods_id,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      VALUES(t,e,c,id,one.undoes,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
        -one.amount,'gathered',one.movement,entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,id,s.movement_id,s.item_id,-s.share_minor,-s.stocked_minor,place.effective_at,place.recorded_at
        FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,one.undoes);
    INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor)
      SELECT t,e,c,id,s.position,s.account_id,s.role_id,s.members,-s.amount_minor FROM platform.stock_finish_sources s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,one.undoes); END LOOP; END $$;

-- 0348 whole; the accounting day of the goods is asked once, not once for every cost of the item.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_movement_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cost platform.stock_cost_additions; today date; BEGIN
  IF NEW.reversal_of_movement_id IS NOT NULL AND EXISTS (SELECT FROM platform.stock_cost_shares s
      JOIN platform.inventory_movement_facts o USING (tenant_id,environment_id,company_id,movement_id)
      WHERE o.operation_id=NEW.operation_id AND (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of_movement_id)
        AND NOT north_star_internal.bill_price_addition(NEW.company_id,s.addition_id)
        AND north_star_internal.stock_cost_standing(NEW.company_id,s.addition_id)) THEN RAISE EXCEPTION 'stockCost.receiptHasCost'; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id) AND (s.effective_at,s.recorded_at)>(NEW.effective_at,NEW.recorded_at)) THEN
    RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- Only for an item with such cents: a company without books has no accounting day to ask for.
  IF NEW.quantity_delta<0 AND EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id) AND s.stocked_minor<>0) THEN
    today:=north_star_internal.ledger_business_day(NEW.company_id,NEW.effective_at);
    SELECT a.* INTO cost FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id)
        AND s.stocked_minor<>0 AND a.accounting_date>today
        -- The void of a cheaper bill gives the goods their cost again, from its own day.
        AND (north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id) OR (a.split='bill' AND a.undoes IS NOT NULL AND s.stocked_minor>0))
      ORDER BY a.accounting_date DESC,a.addition_id LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION '%: % %',CASE WHEN cost.split<>'bill' THEN 'stockCost.beforeCost' WHEN cost.undoes IS NULL THEN 'billPrice.beforeBill'
        ELSE 'billPrice.beforeVoid' END,cost.accounting_date,coalesce((SELECT north_star_internal.stock_cost_names(
        NEW.company_id,p.release_id,cost.source_entity_id,ARRAY[cost.source_record_id])->>cost.source_record_id::text
      FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(NEW.tenant_id,NEW.environment_id)),''); END IF; END IF;
  RETURN NEW; END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_finish_parts(jsonb,numeric[]),north_star_internal.stock_finish_undo_plan(uuid,uuid,jsonb,date,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
-- As the question it takes the place of (0288).
REVOKE ALL ON FUNCTION north_star_internal.stock_finish_review(text,uuid,uuid,uuid,uuid,uuid,uuid,jsonb,timestamptz) FROM PUBLIC,north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_finish_review(text,uuid,uuid,uuid,uuid,uuid,uuid,jsonb,timestamptz) TO north_star_module_runtime;
