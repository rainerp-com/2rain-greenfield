-- BILL-PRICE-1. A supplier's bill at another price than the goods came in at.
-- The bill's price is the purchase price, and that is part of the cost of goods
-- (ADR-0093 §3, amendment of 2026-12-26): what is still here changes the value of
-- stock, what is gone goes to cost of sales, on the record it was taken for.
--
-- Only where a bill type chose it (`declareStockCosts`, `billPrice`), and only for
-- a person who may add that type's costs to stock and may read what the goods
-- cost. Everybody and everything else is refused as before, in the same words.
--
-- No second costing method: each bill line's difference is one value-only fact of
-- 0261 at the end of the item's book, traced by `stock_cost_trace`. No stored
-- movement and no cost of an arrival changes. One journal entry, the bill's own:
-- clearing at the arrival's cost, the difference in stock and cost of sales, the
-- supplier is owed what the bill says. The void mirrors the entry and the facts.
--
-- What is gone goes to the shop, department or place each take was booked for (0330)
-- and, on lines, to the section it was taken for (0334), as a later cost does.
--
-- Locks: the items before the order and the clearing rows, as every stock posting takes them.

-- The items whose goods a bill's difference follows, for the proof of its marks (0330).
ALTER TABLE platform.bill_clearing_claims ADD COLUMN taken_from jsonb;

-- One bill can hold several such facts, one for each line, in its one entry and
-- either way: a line can also be cheaper than its goods came in at.
-- `gone`: what of it left stock before, for each record that took it, in signed cents.
ALTER TABLE platform.stock_cost_additions ADD COLUMN bill_line_id uuid, ADD COLUMN gone jsonb,
  DROP CONSTRAINT stock_cost_additions_split_check, DROP CONSTRAINT stock_cost_additions_check,
  DROP CONSTRAINT stock_cost_additions_invocation_id_key,
  DROP CONSTRAINT stock_cost_additions_tenant_id_environment_id_entry_id_key,
  ADD CONSTRAINT stock_cost_additions_split_check CHECK (split IN ('value','quantity','typed','gathered','bill') AND (split='bill')=(bill_line_id IS NOT NULL) AND (split='bill')=(gone IS NOT NULL)),
  ADD CONSTRAINT stock_cost_additions_check CHECK (amount_minor<>0 AND (split='bill' OR (amount_minor>0)=(undoes IS NULL))),
  ADD CONSTRAINT stock_cost_additions_invocation_once UNIQUE NULLS NOT DISTINCT (invocation_id,bill_line_id),
  ADD CONSTRAINT stock_cost_additions_entry_once UNIQUE NULLS NOT DISTINCT (tenant_id,environment_id,entry_id,bill_line_id);

-- Whether a release lets the price of this type of bill follow the goods.
CREATE FUNCTION north_star_internal.bill_price_chosen(released uuid,entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'lifecycle'='active' AND o->'stockCost' @> jsonb_build_object('act','add','entityId',entity,'billPrice','followsGoods'))
$$;

-- And whether this person may do it for these arrivals: the right to add a cost of
-- this bill to stock, and to read what each of them cost (0261's one rule).
CREATE FUNCTION north_star_internal.bill_price_follows(c uuid,entity text,movements uuid[]) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); released uuid; ops text[]; BEGIN
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF released IS NULL OR NOT north_star_internal.bill_price_chosen(released,entity) THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE o->>'lifecycle'='active' AND o->'stockCost' @> jsonb_build_object('act','add','entityId',entity,'billPrice','followsGoods')
        AND north_star_internal.ledger_may(c,o->>'permissionId',entity) IS TRUE) THEN RETURN false; END IF;
  ops:=north_star_internal.stock_cost_readable(c,released);
  RETURN cardinality(ops)>0 AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(movements)
      AND m.effect='receive' AND m.operation_id<>ALL(ops)); END $$;

-- Whether a part of this arrival already stands on an issued bill.
CREATE FUNCTION north_star_internal.bill_price_billed(c uuid,receipt uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.bill_clearing_claims h USING (tenant_id,environment_id,company_id,claim_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt)
      AND h.reason_code='openItem.issue' AND s.reversal_of IS NULL AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements u
        WHERE (u.tenant_id,u.environment_id,u.company_id,u.reversal_of)=(s.tenant_id,s.environment_id,s.company_id,s.settlement_id)))
$$;

CREATE FUNCTION north_star_internal.bill_price_addition(c uuid,addition uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id,a.addition_id,a.split)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,addition,'bill'))
$$;

-- What one entry of a bill put into the stock account, or its void took out.
CREATE FUNCTION north_star_internal.bill_price_stocked(c uuid,entry uuid) RETURNS TABLE(account_id uuid,net numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT b.asset_account,sum(s.stocked_minor) FROM platform.stock_cost_additions a
    JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)
    JOIN platform.stock_accounting_companies b USING (tenant_id,environment_id,company_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.split)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entry,'bill')
    GROUP BY 1 HAVING sum(s.stocked_minor)<>0
$$;

-- Each line's settled difference is one fact of the same entry, whole.
CREATE FUNCTION north_star_internal.bill_price_agrees(c uuid,claim uuid,entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM (SELECT s.bill_line_id AS line,s.movement_id AS movement,s.price_variance_minor::numeric AS minor
      FROM platform.bill_clearing_settlements s WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,claim) AND s.price_variance_minor<>0) settled
    FULL JOIN (SELECT a.bill_line_id AS line,h.movement_id AS movement,h.share_minor::numeric AS minor
      FROM platform.stock_cost_additions a LEFT JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.split)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entry,'bill')
        AND a.amount_minor=h.share_minor) followed USING (line,movement,minor)
    WHERE settled.line IS NULL OR followed.line IS NULL)
$$;

-- What the bills that stand on one arrival say its goods cost more, or less, than they came in at.
CREATE FUNCTION north_star_internal.bill_price_on(c uuid,receipt uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(sum(s.share_minor),0)::bigint FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id,a.split)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt,'bill')
$$;
-- 0317's comparison, but for the marked lines: where the bill type chose it and the
-- person may, a bill at another price, or for a part, is compared and not refused.
CREATE OR REPLACE FUNCTION north_star_internal.bill_issue_exact_review(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text; terms jsonb;
  supplier text; matched jsonb; hit jsonb; saved_line jsonb; posted jsonb;
  quantities jsonb; cur text:=facts->>'currency'; scale smallint;
  saved jsonb; claims jsonb:='[]'; grp record; share record; follows boolean; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR stock IS NULL
     OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies s
       WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company))
     OR jsonb_typeof(facts->'lines') IS DISTINCT FROM 'array' OR facts->'lines'='[]'::jsonb
     -- Every line is a receipt-linked stock line: no charge, no mixed line.
     OR EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
       WHERE l->>'lineId' IS NULL OR l->>'receipt' IS NULL OR l->>'item' IS NULL
          OR NOT north_star_internal.open_item_stock_line(company,l)) THEN
    RETURN jsonb_build_object('refused','billClaim.notStockRoute'); END IF;
  terms:=north_star_internal.bill_issue_exact_terms(binding,storage);
  IF terms IS NULL THEN RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;

  -- The receipt comparison, read from the saved records: each receipt line's
  -- one live origin is the order line the bill line names, on an order from
  -- the bill's supplier, for the same item, in the same unit.
  EXECUTE format('SELECT %I::text FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    terms->>'billParty',terms->>'billTable') INTO supplier USING t,e,item_id,company;
  EXECUTE format('SELECT jsonb_agg(jsonb_build_object(''id'',l->>''lineId'',''item'',l->>''item'',
      ''receipt'',l->>''receipt'',''origins'',coalesce(a.n,0),''orderId'',a.parent,''orderLineId'',a.line,
      ''billOrder'',bl.%2$I::text,''billUnit'',bl.%3$I::text,
      ''receiptOrigin'',rl.%6$I::text,''receiptItem'',rl.%7$I::text,''receiptUnit'',rl.%8$I::text,
      ''orderLineParent'',ol.%10$I::text,''orderItem'',ol.%11$I::text,''orderUnit'',ol.%12$I::text,
      ''orderSupplier'',o.%14$I::text,''receiptHeader'',a.header,''billPrice'',bl.%15$I::text,
      ''orderCurrency'',o.%16$I::text) ORDER BY l->>''lineId'')
    FROM jsonb_array_elements($4) l
    LEFT JOIN north_star_module.%1$I bl
      ON (bl.tenant_id,bl.environment_id,bl.record_id,bl.legal_entity_id,bl.%4$I)=($1,$2,(l->>''lineId'')::uuid,$3,$5)
        AND bl.archived_at IS NULL
    LEFT JOIN LATERAL (SELECT count(*) OVER () AS n,a.source_parent_id AS parent,a.source_line_id AS line,
        a.target_header_id AS header
      FROM platform.progress_allocations a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.measure_id,a.link_id,a.target_line_id)=
            ($1,$2,$3,$6,$7,(l->>''receipt'')::uuid)
        AND a.compensates IS NULL AND NOT a.reduces
        AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=a.allocation_id)
      LIMIT 1) a ON true
    LEFT JOIN north_star_module.%5$I rl
      ON (rl.tenant_id,rl.environment_id,rl.record_id,rl.legal_entity_id)=($1,$2,(l->>''receipt'')::uuid,$3)
        AND rl.archived_at IS NULL
    LEFT JOIN north_star_module.%9$I ol
      ON (ol.tenant_id,ol.environment_id,ol.record_id,ol.legal_entity_id)=($1,$2,a.line,$3) AND ol.archived_at IS NULL
    LEFT JOIN north_star_module.%13$I o
      ON (o.tenant_id,o.environment_id,o.record_id,o.legal_entity_id)=($1,$2,a.parent,$3) AND o.archived_at IS NULL',
    terms->>'lineTable',terms->>'lineOrder',terms->>'lineUnit',terms->>'lineParent',
    terms->>'receiptTable',terms->>'receiptOrigin',terms->>'receiptItem',terms->>'receiptUnit',
    terms->>'orderLineTable',terms->>'orderLineParent',terms->>'orderLineItem',terms->>'orderLineUnit',
    terms->>'orderTable',terms->>'orderParty',terms->>'linePrice',terms->>'orderCurrency')
    INTO matched USING t,e,company,facts->'lines',item_id,terms->>'measureId',terms->>'linkId';
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    IF (hit->>'origins')::int<>1 THEN RETURN jsonb_build_object('refused','billClaim.originAmbiguous'); END IF;
    IF supplier IS NULL OR hit->>'orderSupplier' IS DISTINCT FROM supplier THEN
      RETURN jsonb_build_object('refused','billClaim.supplierMismatch'); END IF;
    IF (hit->>'billOrder',hit->>'receiptOrigin',hit->>'orderLineParent')
       IS DISTINCT FROM (hit->>'orderLineId',hit->>'orderLineId',hit->>'orderId') THEN
      RETURN jsonb_build_object('refused','billClaim.orderLineMismatch'); END IF;
    IF (hit->>'receiptItem',hit->>'orderItem') IS DISTINCT FROM (hit->>'item',hit->>'item') THEN
      RETURN jsonb_build_object('refused','billClaim.itemMismatch'); END IF;
    IF hit->>'billUnit' IS NULL OR (hit->>'receiptUnit',hit->>'orderUnit') IS DISTINCT FROM (hit->>'billUnit',hit->>'billUnit') THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF cur IS NULL OR hit->>'orderCurrency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF; END LOOP;

  SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c
    WHERE c->>'entityId'=binding#>>'{item,lines,entityId}' AND c ? 'legalEntity';
  SELECT f->>'physicalName' INTO quantity_column FROM jsonb_array_elements(child->'columns') f
    WHERE f->>'canonicalFieldId'=stock->>'quantityFieldId';
  SELECT r#>>'{relationColumn,physicalName}' INTO parent_column FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,lines,relationId}' AND r->>'sourceEntityId'=child->>'entityId'
      AND r->>'targetEntityId'=binding#>>'{item,entityId}' AND r->>'ownership'='parentScopedChild';
  SELECT r->>'targetEntityId' INTO receipt_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r->>'sourceEntityId'=child->>'entityId';
  SELECT c.minor_unit INTO scale FROM platform.ledger_currencies c WHERE c.currency_code=cur;
  IF quantity_column IS NULL OR parent_column IS NULL OR receipt_type IS NULL OR scale IS NULL THEN
    RETURN jsonb_build_object('refused','billClaim.matchUndeclared'); END IF;
  EXECUTE format('SELECT jsonb_object_agg(record_id,trim_scale(%I::numeric)::text)
    FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL',quantity_column,child->>'physicalTableName',parent_column)
    INTO quantities USING t,e,item_id,company;

  -- The same movement resolution as 0177, but an ambiguous or missing credit
  -- is "not this route", never an error in a preview.
  SELECT jsonb_agg(jsonb_build_object('id',l->>'lineId','quantity',quantities->>(l->>'lineId'),
      'cents',north_star_internal.ledger_minor_units((l->>'base')::numeric,scale),
      'movement',m.ids[1],'credits',coalesce(cardinality(m.ids),0)) ORDER BY l->>'lineId')
    INTO saved FROM jsonb_array_elements(facts->'lines') l
    CROSS JOIN LATERAL (
      SELECT array_agg(r.movement_id) AS ids FROM platform.stock_clearing_entitlements r
      JOIN platform.inventory_movement_facts f
        ON (f.tenant_id,f.environment_id,f.company_id,f.transaction_id,f.movement_id)=
           (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,company,cur)
        AND f.source_line_entity_id=receipt_type
        AND r.source_line_id=(l->>'receipt')::uuid AND r.item_id=(l->>'item')::uuid) m;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved) s
      WHERE (s->>'credits')::int<>1 OR s->>'quantity' IS NULL
        OR s->>'quantity' !~ '^(0|[1-9][0-9]{0,19})([.][0-9]{1,18})?$' OR (s->>'quantity')::numeric<=0
        OR (s->>'cents')::bigint<=0) THEN
    RETURN jsonb_build_object('refused','billClaim.receiptCredit'); END IF;

  -- BILL-PRICE-1: a bill type that chose it, for a person who may add its costs
  -- to stock and read what every one of these arrivals cost.
  follows:=north_star_internal.bill_price_follows(company,binding#>>'{item,entityId}',
    ARRAY(SELECT (s->>'movement')::uuid FROM jsonb_array_elements(saved) s));

  -- Held-free, full quantity: each receipt is unretired and this bill takes
  -- all of what is still open on it, at exactly its share of the cost. Where the
  -- difference follows the goods it may take a part, at the price it says.
  FOR grp IN
    SELECT r.movement_id,r.clearing_account_id,r.original_entry_id,r.original_line_number,
           r.quantity-used.units AS open_quantity,(r.amount_minor-used.cents)::bigint AS open_minor,
           EXISTS (SELECT FROM platform.stock_clearing_retirements x
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,company,r.movement_id)) AS retired,
           lines.billed,lines.cents,lines.items
    FROM (SELECT (s->>'movement')::uuid AS movement_id,sum((s->>'quantity')::numeric) AS billed,
            sum((s->>'cents')::bigint) AS cents,
            jsonb_agg(jsonb_build_object('id',s->>'id','quantity',s->>'quantity')) AS items
          FROM jsonb_array_elements(saved) s GROUP BY 1) lines
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,company,lines.movement_id)
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
      FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,company,r.movement_id)
        AND s.reversal_of IS NULL AND NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements undo
          WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,company,s.settlement_id))
    ) used
    ORDER BY r.movement_id LOOP
    IF grp.retired OR grp.open_quantity<=0 OR grp.open_minor<=0 THEN
      RETURN jsonb_build_object('refused','billClaim.receiptClosed'); END IF;
    IF grp.billed<>grp.open_quantity AND (NOT follows OR binding ? 'tax' OR grp.billed>grp.open_quantity) THEN
      RETURN jsonb_build_object('refused','billClaim.partialQuantity'); END IF;
    -- Tax given back later follows the one bill of an arrival; two could not be told apart.
    IF binding ? 'tax' AND north_star_internal.bill_price_billed(company,grp.movement_id) THEN
      RETURN jsonb_build_object('refused','billClaim.partialQuantity'); END IF;
    IF grp.cents<>grp.open_minor AND NOT follows THEN
      RETURN jsonb_build_object('refused','billClaim.partialCost'); END IF;
    FOR share IN SELECT * FROM north_star_internal.bill_clearing_relief(grp.open_quantity,grp.open_minor,grp.items) LOOP
      SELECT s INTO saved_line FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text;
      IF NOT follows AND share.clearing_minor IS DISTINCT FROM (saved_line->>'cents')::bigint THEN
        RETURN jsonb_build_object('refused','billClaim.lineShare'); END IF;
      SELECT x INTO hit FROM jsonb_array_elements(matched) x WHERE x->>'id'=share.bill_line_id::text;
      claims:=claims || jsonb_build_array(jsonb_build_object(
        'lineId',share.bill_line_id,'movementId',grp.movement_id,
        'quantity',(SELECT s->>'quantity' FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text),
        'clearingMinor',share.clearing_minor::text,'clearingAccountId',grp.clearing_account_id,
        'originalEntryId',grp.original_entry_id,'originalLine',grp.original_line_number,
        'openQuantity',trim_scale(grp.open_quantity)::text,'openMinor',grp.open_minor::text,
        'supplierId',supplier,'orderId',hit->>'orderId','orderLineId',hit->>'orderLineId',
        'receiptLineId',hit->>'receipt','unit',hit->>'billUnit')
        || CASE WHEN share.clearing_minor=(saved_line->>'cents')::bigint THEN '{}'::jsonb
          ELSE jsonb_build_object('lineCostMinor',saved_line->>'cents','billPrice',hit->>'billPrice') END); END LOOP; END LOOP;
  IF jsonb_array_length(claims)<>jsonb_array_length(facts->'lines') THEN
    RETURN jsonb_build_object('refused','billClaim.linesChanged'); END IF;

  -- The matcher's own read of each posted receipt (0171), then its line
  -- checks (match-variance.ts): the posted currency and unit, the saved amount
  -- as quantity x unit price rounded once at the currency scale, and no price
  -- difference from the receipt's unit cost, so nothing can be held, unless the
  -- difference follows the goods.
  FOR hit IN SELECT x FROM jsonb_array_elements(matched) x LOOP
    SELECT s INTO saved_line FROM jsonb_array_elements(saved) s WHERE s->>'id'=hit->>'id';
    SELECT jsonb_agg(to_jsonb(p)) INTO posted FROM north_star_internal.match_posted_source(company,
      terms->>'receiptEntity',terms->>'receiptLineEntity',(hit->>'receiptHeader')::uuid,(hit->>'receipt')::uuid,
      terms->>'measureId',terms->>'linkId',terms->>'orderEntity',(hit->>'orderId')::uuid,
      (hit->>'orderLineId')::uuid,(hit->>'item')::uuid) p;
    IF jsonb_array_length(coalesce(posted,'[]'))<>1 OR posted->0->>'movement_id' IS DISTINCT FROM saved_line->>'movement' THEN
      RETURN jsonb_build_object('refused','billClaim.sourceUnavailable'); END IF;
    IF posted->0->>'currency' IS DISTINCT FROM cur THEN
      RETURN jsonb_build_object('refused','billClaim.currencyMismatch'); END IF;
    IF posted->0->>'unit_id' IS DISTINCT FROM hit->>'billUnit' THEN
      RETURN jsonb_build_object('refused','billClaim.unitMismatch'); END IF;
    IF hit->>'billPrice' IS NULL OR hit->>'billPrice' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR posted->0->>'unit_cost' !~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
       OR round((saved_line->>'quantity')::numeric*(hit->>'billPrice')::numeric*power(10::numeric,scale)) IS DISTINCT FROM (saved_line->>'cents')::numeric THEN
      RETURN jsonb_build_object('refused','billClaim.amountMismatch'); END IF;
    IF (hit->>'billPrice')::numeric<>(posted->0->>'unit_cost')::numeric AND NOT follows THEN
      RETURN jsonb_build_object('refused','billClaim.priceVariance'); END IF;
    SELECT jsonb_agg(CASE WHEN c->>'lineId'=hit->>'id' AND c ? 'lineCostMinor'
        THEN c||jsonb_build_object('receivedPrice',posted->0->>'unit_cost') ELSE c END) INTO claims FROM jsonb_array_elements(claims) c; END LOOP;
  RETURN jsonb_build_object('claims',(SELECT jsonb_agg(c ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c)); END $$;

-- 0317's plan; the difference of a bill's price stands beside the clearing, in
-- stock and in cost of sales, and in the digest with where it goes.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claim_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=facts->'billClaims'; saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb;
  taxes jsonb; unclaimed text; difference jsonb; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF (components<>'[]'::jsonb AND NOT binding ? 'tax')
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
  -- The goods keep the cost they came in at only when every cent of the tax is
  -- claimed. What the rest does to that cost is the accountant's to say.
  SELECT k.label INTO unclaimed FROM jsonb_array_elements(components) c JOIN platform.tax_components k
      ON (k.tenant_id,k.environment_id,k.component_id)=(t,e,c->>'componentId')
    WHERE (c->>'tax')::numeric IS DISTINCT FROM (c->>'recoverable')::numeric ORDER BY k.label LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'billClaim.taxNotClaimed: %',unclaimed; END IF;
  -- Price each claimed line under its stored clearing account's own role, not
  -- an expense role: the counter plan then checks dates, scale, books and the
  -- payable exactly as for any bill, and its counter legs are replaced below.
  SELECT coalesce(jsonb_agg(DISTINCT to_jsonb(a.kind_role_id)),'[]') INTO roles
    FROM jsonb_array_elements(claims) x JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid);
  plan:=north_star_internal.open_item_post_counter_plan(
    jsonb_set(jsonb_set(binding,'{item,posting,counterRole}',
      (binding#>'{item,posting,counterRole}')-'stockLines'-'stockLineFieldId'),
      '{item,posting,counterRole,allowedRoleIds}',
      coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}','[]') || roles),company,item_id,
    saved || jsonb_build_object('lines',(SELECT jsonb_agg(l || jsonb_build_object('role',a.kind_role_id) ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      JOIN jsonb_array_elements(claims) x ON x->>'lineId'=l->>'lineId'
      JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid))),
    components);
  -- No journal, no clearing: the stock guard decides as before.
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE l->>'roleId'='northstar.ledger:role.tax_recoverable' AND l->>'side'='D';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,
      'amount',c.amount::text,'side','D') ORDER BY a.account_id) INTO clearing
    FROM (SELECT (x->>'clearingAccountId')::uuid AS account_id,sum((x->>'clearingMinor')::bigint) AS amount
          FROM jsonb_array_elements(claims) x GROUP BY 1) c
    JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  difference:=north_star_internal.bill_price_plan(company,north_star_internal.ledger_civil_date(facts->>'day'),facts->>'currency',claims);
  IF control->>'side' IS DISTINCT FROM 'C'
     OR jsonb_array_length(coalesce(clearing,'[]')) IS DISTINCT FROM
        (SELECT count(DISTINCT x->>'clearingAccountId')::int FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((x->>'clearingMinor')::bigint) FROM jsonb_array_elements(claims) x)
       + coalesce((difference->>'amount')::bigint,0)
       + (SELECT coalesce(sum((l->>'amount')::bigint),0) FROM jsonb_array_elements(taxes) l)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'amount')::bigint) FROM jsonb_array_elements(plan->'legs') l
          WHERE l->>'side'='D') THEN
    RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
  clearing:=clearing || taxes || coalesce(difference->'legs','[]');
  -- The approver confirms the claims through the digest only. The runtime's
  -- review shows the ledger legs, never the receipts, splits or balances; the
  -- post settles from its own locked facts.
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control))
    || CASE WHEN difference IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('priceDifference',difference-'legs') END;
  RETURN plan || jsonb_build_object('postingDigest',
    encode(sha256(convert_to((plan || jsonb_build_object('claims',claims))::text,'UTF8')),'hex')); END $$;

-- 0317's claim of the cleared arrivals; the items of a price difference are locked
-- before the order and the arrivals, as receiving takes them.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claimed(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; taxed jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- BC-2: a claimed bill's void claims its exact mirror, then undoes every
  -- settlement of the issue, in the same writer call.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    PERFORM north_star_internal.bill_void_exact(grant_key,released,operation,item_id,binding);
    RETURN; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    -- The moved v2 body refuses any such grant itself; anything else is v1 or void.
    IF binding->>'bindingVersion' = 'openItem.issue/v2' THEN
      PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    ELSE PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id); END IF;
    RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NOT NULL THEN facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company); END IF;
  IF facts ? 'billClaims' THEN
    -- The compared records, then the receipts in movement order, then the
    -- claims again from a fresh snapshot: a supplier, order, unit or bill that
    -- changed after approval changes them, so the confirmed digest no longer
    -- matches and nothing is claimed.
    PERFORM north_star_internal.bill_price_lock(storage,company,ARRAY(SELECT (c->>'movementId')::uuid
      FROM jsonb_array_elements(facts->'billClaims') c WHERE c ? 'lineCostMinor'));
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    taxed := north_star_internal.open_item_assessed_tax(item->>'entityId',item_id,company,g.invocation_id);
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts || taxed-'components',taxed->'components');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,taken_from,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
          CASE WHEN plan ? 'priceDifference' THEN (SELECT jsonb_agg(DISTINCT l->'item') FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l) END,
          north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',
            north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
            jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
              'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
              'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
        RETURNING claim_id INTO claim; END IF; END IF;
  PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
  -- After the one writer call, so the confirmed body's own plan sees the
  -- receipts as approved. The deferred check below ties both to the entry.
  IF claim IS NOT NULL THEN
    INSERT INTO platform.bill_clearing_settlements
      (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
       quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      SELECT t,e,company,claim,(c->>'movementId')::uuid,(c->>'lineId')::uuid,facts->>'currency',
        (c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint,
        coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint-(c->>'clearingMinor')::bigint,0
      FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId';
    IF plan ? 'priceDifference' THEN
      PERFORM north_star_internal.bill_price_book(released,operation,company,item->>'entityId',item_id,grant_key,plan->'priceDifference'); END IF; END IF; END $$;

-- 0182's exact void; a price difference leaves stock and cost of sales in the same mirror.
CREATE OR REPLACE FUNCTION north_star_internal.bill_void_exact(
  grant_key uuid, released uuid, operation text, item_id uuid, binding jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; item jsonb:=binding->'item'; storage jsonb; header jsonb;
  company uuid; revision bigint; issue platform.bill_clearing_claims;
  prior platform.open_item_post_dispositions; original platform.ledger_entries;
  day date; mirror jsonb; provenance jsonb; claim uuid; undone integer; BEGIN
  -- The v1 body checks the same grant again; refuse here before any claim.
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_void'
     OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.void/v1'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
     OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  -- The core's own write in this transaction, at the approved revision.
  EXECUTE format('SELECT legal_entity_id,revision FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL AND xmin=pg_current_xact_id()::xid FOR NO KEY UPDATE',header->>'physicalTableName')
    INTO company,revision USING t,e,item_id;
  IF company IS NULL OR revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1 THEN
    RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  -- The one posted issue of this bill in this company, and no earlier void.
  SELECT * INTO issue FROM platform.bill_clearing_claims c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
          (t,e,company,item->>'entityId',item_id,'openItem.issue');
  IF NOT FOUND THEN RAISE EXCEPTION 'billClaim.voidUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,company,item->>'entityId',item_id,'openItem.void')) THEN
    RAISE EXCEPTION 'billClaim.alreadyVoided'; END IF;
  SELECT * INTO prior FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (t,e,company,item->>'entityId',item_id,'openItem.issue',issue.grant_id);
  SELECT * INTO original FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code)=(t,e,company,prior.entry_id,prior.currency_code)
      AND x.entry_kind='posting' AND x.reason_code='openItem.issue'
      AND (x.source_type_id,x.record_id)=(item->>'entityId',item_id) AND x.inputs_digest=issue.inputs_digest;
  IF NOT FOUND THEN RAISE EXCEPTION 'billClaim.originChanged'; END IF;
  day:=greatest(north_star_internal.ledger_business_day(company,clock_timestamp()),original.accounting_date);
  PERFORM north_star_internal.bill_price_lock(storage,company,ARRAY(SELECT s.movement_id FROM platform.bill_clearing_settlements s
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,issue.claim_id) AND s.price_variance_minor<>0));
  PERFORM FROM north_star_internal.bill_lock_receipts(company,original.currency_code,
    ARRAY(SELECT DISTINCT s.movement_id FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,issue.claim_id) AND s.reversal_of IS NULL));
  -- The writer's own mirror, date and provenance for this void (0155), so the
  -- claim names the digest of the one entry the writer will accept.
  PERFORM north_star_internal.bill_price_void_ready(company,original.entry_id,day);
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
           'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
           CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
           ORDER BY l.line_number)
    INTO mirror FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original.entry_id,original.currency_code);
  provenance:=jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',0,'ruleId',original.rule_id,'ruleVersion',original.rule_version,'reasonCode','openItem.void',
    'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key);
  INSERT INTO platform.bill_clearing_claims
    (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,original_entry_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.void',grant_key,released,original.entry_id,
      north_star_internal.ledger_entry_digest(company,'posting',original.currency_code,day,mirror,provenance))
    RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id);
  -- Each original settlement negated once from its own stored row, zero-cent
  -- shares included. The row trigger (0174) requires the exact mirror.
  INSERT INTO platform.bill_clearing_settlements
    (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
     quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor,reversal_of)
    SELECT o.tenant_id,o.environment_id,o.company_id,claim,o.movement_id,o.bill_line_id,o.currency_code,
      -o.quantity,-o.clearing_minor,-o.line_cost_minor,-o.price_variance_minor,-o.tax_variance_minor,o.settlement_id
    FROM platform.bill_clearing_settlements o
    WHERE (o.tenant_id,o.environment_id,o.company_id,o.claim_id)=(t,e,company,issue.claim_id) AND o.reversal_of IS NULL
    ORDER BY o.settlement_id;
  GET DIAGNOSTICS undone = ROW_COUNT;
  IF undone=0 THEN RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  PERFORM north_star_internal.bill_price_unbook(released,operation,company,original.entry_id,grant_key); END $$;

-- 0181's look at the finished issue; what it put into stock and each line's
-- difference are looked at too, and a part of an arrival may be billed where chosen.
CREATE OR REPLACE FUNCTION north_star_internal.bill_claim_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry uuid; BEGIN
  IF NEW.reason_code <> 'openItem.issue' THEN RETURN NULL; END IF;
  SELECT d.entry_id INTO entry FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id);
  IF entry IS NULL OR NOT EXISTS (SELECT FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)) THEN
    RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  IF EXISTS (SELECT FROM
      (SELECT l.account_id,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
       FROM platform.ledger_lines l JOIN platform.ledger_origin_accounts o
         ON (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
       WHERE (l.tenant_id,l.environment_id,l.entry_id)=(NEW.tenant_id,NEW.environment_id,entry) GROUP BY 1) posted
      FULL JOIN
      (SELECT r.clearing_account_id AS account_id,sum(s.clearing_minor) AS net
       FROM platform.bill_clearing_settlements s JOIN platform.stock_clearing_entitlements r
         USING (tenant_id,environment_id,company_id,movement_id)
       WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)
       GROUP BY 1
       UNION ALL SELECT * FROM north_star_internal.bill_price_stocked(NEW.company_id,entry)) settled USING (account_id)
      WHERE posted.net IS DISTINCT FROM settled.net) THEN
    RAISE EXCEPTION 'billClaim.clearingMismatch'; END IF;
  IF NOT north_star_internal.bill_price_agrees(NEW.company_id,NEW.claim_id,entry) THEN
    RAISE EXCEPTION 'billClaim.differenceMismatch'; END IF;
  IF EXISTS (SELECT FROM platform.stock_clearing_entitlements r
      CROSS JOIN LATERAL (
        SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
        FROM platform.bill_clearing_settlements s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(r.tenant_id,r.environment_id,r.company_id,r.movement_id)
          AND s.reversal_of IS NULL AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
            WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(s.tenant_id,s.environment_id,s.company_id,s.settlement_id))
      ) used
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
        AND r.movement_id IN (SELECT s.movement_id FROM platform.bill_clearing_settlements s
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id))
        AND (used.units IS DISTINCT FROM r.quantity OR used.cents IS DISTINCT FROM r.amount_minor)
        AND (used.units>=r.quantity OR used.cents>r.amount_minor OR NOT north_star_internal.bill_price_chosen(NEW.release_id,NEW.entity_id))) THEN
    RAISE EXCEPTION 'billClaim.reliefExceeded'; END IF;
  RETURN NULL; END $$;

-- 0182's look at the finished void, the same way.
CREATE OR REPLACE FUNCTION north_star_internal.bill_void_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry uuid; issue platform.bill_clearing_claims; issued uuid; BEGIN
  IF NEW.reason_code <> 'openItem.void' THEN RETURN NULL; END IF;
  SELECT d.entry_id INTO entry FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id);
  SELECT * INTO issue FROM platform.bill_clearing_claims c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,'openItem.issue');
  SELECT d.entry_id INTO issued FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,'openItem.issue',issue.grant_id);
  IF entry IS NULL OR issued IS NULL OR NEW.original_entry_id IS DISTINCT FROM issued THEN
    RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  IF EXISTS (SELECT FROM platform.bill_clearing_settlements o
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,issue.claim_id)
        AND o.reversal_of IS NULL AND (SELECT count(*) FROM platform.bill_clearing_settlements u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id,u.reversal_of)=
                (o.tenant_id,o.environment_id,o.company_id,NEW.claim_id,o.settlement_id))<>1)
     OR EXISTS (SELECT FROM platform.bill_clearing_settlements u
      WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)
        AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.settlement_id,o.claim_id)=
                (u.tenant_id,u.environment_id,u.company_id,u.reversal_of,issue.claim_id))) THEN
    RAISE EXCEPTION 'billClaim.voidIncomplete'; END IF;
  IF EXISTS (SELECT FROM
      (SELECT l.account_id,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
       FROM platform.ledger_lines l JOIN platform.ledger_origin_accounts o
         ON (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
       WHERE (l.tenant_id,l.environment_id,l.entry_id)=(NEW.tenant_id,NEW.environment_id,entry) GROUP BY 1) posted
      FULL JOIN
      (SELECT r.clearing_account_id AS account_id,sum(s.clearing_minor) AS net
       FROM platform.bill_clearing_settlements s JOIN platform.stock_clearing_entitlements r
         USING (tenant_id,environment_id,company_id,movement_id)
       WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)
       GROUP BY 1
       UNION ALL SELECT * FROM north_star_internal.bill_price_stocked(NEW.company_id,entry)) settled USING (account_id)
      WHERE posted.net IS DISTINCT FROM settled.net) THEN
    RAISE EXCEPTION 'billClaim.clearingMismatch'; END IF;
  IF NOT north_star_internal.bill_price_agrees(NEW.company_id,NEW.claim_id,entry) THEN
    RAISE EXCEPTION 'billClaim.differenceMismatch'; END IF;
  RETURN NULL; END $$;

-- 0248's guard. An arrival can stand on two bills, a part on each: while goods of
-- it are away, neither is voided.
CREATE OR REPLACE FUNCTION north_star_internal.bill_goods_returned() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.stock_return_credits_due d
      ON (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)=
         (s.tenant_id,s.environment_id,s.company_id,s.movement_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.settlement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of)
        AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id,u.kind)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id,'takeBack')),0))
    THEN RAISE EXCEPTION 'billClaim.goodsReturned'; END IF;
  RETURN NEW; END $$;

-- 0248's position of an arrival: billed goods leave at what their bill says they cost.
CREATE OR REPLACE FUNCTION north_star_internal.stock_receipt_position(t uuid,e uuid,c uuid,receipt uuid,own uuid DEFAULT NULL)
RETURNS TABLE(booked boolean,billed boolean,bill_claim uuid,units numeric,minor numeric,gone_units numeric,gone_minor numeric,
  unit_minor_n numeric,unit_minor_d numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH src AS (SELECT m.quantity_delta AS units,coalesce(k.minor_delta,0) AS minor,
      (k.unit_cost->>'n')::numeric*power(10::numeric,k.minor_scale) AS n,(k.unit_cost->>'d')::numeric AS d,r.movement_id IS NOT NULL AS booked
    FROM platform.inventory_movement_facts m
    LEFT JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_clearing_entitlements r USING(tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,receipt)
  ), live AS (SELECT h.reason_code,s.claim_id,s.quantity,s.clearing_minor,s.price_variance_minor FROM platform.bill_clearing_settlements s
      JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,receipt) AND s.reversal_of IS NULL
      AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
        WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,c,s.settlement_id))
  -- Billed in part: what is not billed yet goes back first, at its own cost.
  ), standing AS (SELECT min(claim_id::text)::uuid AS claim,sum(quantity) AS units,sum(clearing_minor+price_variance_minor) AS minor,sum(clearing_minor) AS cleared FROM live WHERE reason_code='openItem.issue'
  ), part AS (SELECT standing.* FROM standing,src WHERE standing.units+(SELECT coalesce(sum(quantity),0) FROM live WHERE reason_code='stock.return')<src.units
  ), bill AS (SELECT standing.* FROM (SELECT) one LEFT JOIN standing ON NOT EXISTS (SELECT FROM part)
  ), sent AS (SELECT coalesce(sum(quantity),0) AS units,coalesce(sum(clearing_minor),0) AS minor FROM live WHERE reason_code='stock.return'
  ), due AS (SELECT coalesce(sum(d.quantity-coalesce(b.units,0)),0) AS units,coalesce(sum(d.amount_minor-coalesce(b.minor,0)),0) AS minor
      FROM platform.stock_return_credits_due d LEFT JOIN LATERAL (
        SELECT sum(u.quantity) AS units,sum(u.clearing_minor) AS minor FROM platform.stock_return_credit_uses u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id,u.kind)=(t,e,c,d.movement_id,'takeBack')) b ON true
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)=(t,e,c,receipt)
  ), plain AS (SELECT coalesce(-sum(m.quantity_delta),0) AS units,coalesce(-sum(k.minor_delta),0) AS minor
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)=(t,e,c,receipt) AND m.transaction_id IS DISTINCT FROM own)
  SELECT src.booked,bill.units IS NOT NULL,bill.claim,
    CASE WHEN bill.units IS NOT NULL THEN bill.units ELSE src.units-coalesce(part.units,0) END,CASE WHEN bill.units IS NOT NULL THEN bill.minor ELSE src.minor-coalesce(part.cleared,0) END,
    CASE WHEN bill.units IS NOT NULL THEN due.units WHEN src.booked THEN sent.units ELSE plain.units END,
    CASE WHEN bill.units IS NOT NULL THEN due.minor WHEN src.booked THEN sent.minor ELSE plain.minor END,src.n,src.d
  FROM src CROSS JOIN bill CROSS JOIN sent CROSS JOIN due CROSS JOIN plain LEFT JOIN part ON true
$$;

-- 0250's position of a line that goes back, for its page; it says when the arrival is billed in part.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_back_position(t uuid,e uuid,c uuid,fact jsonb,entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH own AS (SELECT m.movement_id,m.transaction_id,m.quantity_delta FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.source_entity_id,m.source_record_id)=
        (t,e,c,(fact->>'movement_id')::uuid,entity,record)),
    due AS (SELECT d.*,coalesce(u.units,0) AS used_units,coalesce(u.minor,0) AS used_minor FROM platform.stock_return_credits_due d
      LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,d.movement_id)) u ON true
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,(fact->>'movement_id')::uuid))
  SELECT CASE WHEN fact->>'reversal_of_movement_id' IS NULL THEN
    (SELECT jsonb_build_object('quantity_delta',-(fact->>'quantity_delta')::numeric,
        'returned_quantity',(fact->>'quantity_delta')::numeric-(p.units-p.gone_units),
        'own_quantity',(SELECT -own.quantity_delta FROM own),'position',jsonb_build_object(
          'billed',CASE WHEN EXISTS (SELECT FROM own) THEN EXISTS (SELECT FROM platform.stock_return_credits_due d JOIN own
              ON (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,own.movement_id)) ELSE p.booked AND p.billed END,
          'units',trim_scale(p.units)::text,'minor',p.minor::text,'goneUnits',trim_scale(p.gone_units)::text,'goneMinor',p.gone_minor::text,
          'unitMinorN',trim_scale(p.unit_minor_n)::text,'unitMinorD',trim_scale(p.unit_minor_d)::text)
          ||CASE WHEN p.booked AND NOT p.billed AND north_star_internal.bill_price_billed(c,(fact->>'movement_id')::uuid) THEN '{"partBilled":true}'::jsonb
          WHEN p.booked AND p.billed AND north_star_internal.bill_price_on(c,(fact->>'movement_id')::uuid)<>0 THEN '{"atBillPrice":true}'::jsonb ELSE '{}'::jsonb END)
      FROM north_star_internal.stock_receipt_position(t,e,c,(fact->>'movement_id')::uuid,(SELECT own.transaction_id FROM own)) p)
  ELSE (SELECT jsonb_build_object('returned_quantity',coalesce((SELECT due.used_units FROM due),-(fact->>'quantity_delta')::numeric),
      'own_quantity',(SELECT own.quantity_delta FROM own),'position',(SELECT jsonb_build_object('billed',true,
        'units',trim_scale(due.quantity)::text,'minor',due.amount_minor::text,'goneUnits',trim_scale(due.used_units)::text,
        'goneMinor',due.used_minor::text) FROM due))) END
$$;

-- 0311's hold before a delivery is taken back; the items before the clearing rows, as
-- everybody takes them, and an arrival billed in part is billed.
CREATE OR REPLACE FUNCTION platform.delivery_undo_hold(company uuid, slip_lines uuid[], customer_lines uuid[], arrival_lines uuid[])
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR company IS NULL OR slip_lines IS NULL OR customer_lines IS NULL OR arrival_lines IS NULL
    THEN RAISE EXCEPTION 'delivery.invalid'; END IF;
  -- A bill issued while this waited must be seen.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(SELECT l::text FROM unnest(customer_lines) l));
  PERFORM north_star_internal.bill_price_lock(north_star_internal.ledger_release_projection((SELECT p.release_id FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id) = (t, e)), 'northstar.compiler:projection-family.storage-target'), company,
    ARRAY(SELECT m.movement_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)));
  PERFORM FROM platform.stock_clearing_entitlements r JOIN platform.inventory_movement_facts m
      USING (tenant_id, environment_id, company_id, movement_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
    ORDER BY r.movement_id FOR UPDATE OF r;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id, s.environment_id, s.legal_entity_id) = (t, e, company)
      AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND (s.quantity_line_id = ANY (slip_lines)
        OR (s.quantity_line_id IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(s.sources) x
          WHERE x->>'recordId' = ANY (ARRAY(SELECT l::text FROM unnest(customer_lines) l))))))
    THEN RETURN 'customer'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_receipt_position(t, e, company, m.movement_id) p
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
        AND m.effect = 'receive' AND m.reversal_of_movement_id IS NULL AND (p.billed OR north_star_internal.bill_price_billed(company, m.movement_id)))
    THEN RETURN 'supplier'; END IF;
  RETURN NULL; END $$;

-- 0330's costs of an order: the lines of one bill share an entry, so its net counts once,
-- less what of it belongs to goods the order made itself.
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
    FROM named n LEFT JOIN platform.stock_cost_additions d ON (d.tenant_id,d.environment_id,d.company_id,d.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id) AND d.split<>'bill'
$$;

-- 0330's plan of finished goods: the difference of a bill's own price is before tax, so it asks nothing about tax.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_plan(released uuid,operation text,c uuid,record uuid,made uuid,quantity numeric,used numeric,day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=north_star_internal.inventory_stock_plan(t,e,released); route jsonb; ord record; books platform.ledger_companies; asset uuid;
  finished numeric; remaining numeric; divisor numeric; kinds uuid[]; missing integer; other jsonb; latest date; currencies text[]; held numeric; amount numeric; accounts jsonb; legs jsonb; scale smallint; plan jsonb; BEGIN
  SELECT asset_account INTO asset FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  SELECT v INTO route FROM jsonb_array_elements(stock#>'{documentStock,operations}') v WHERE v->>'operationId'=operation AND v#>'{block,gathers}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(stock,route,c,record);
  IF ord.item IS NULL THEN RAISE EXCEPTION 'stockFinish.itemMissing'; END IF;
  IF ord.item<>made THEN RAISE EXCEPTION 'stockFinish.otherItem'; END IF;
  IF coalesce(ord.planned,0)<=0 THEN RAISE EXCEPTION 'stockFinish.quantityMissing'; END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,ord.entity,record,ord.item); finished:=north_star_internal.stock_finished(c,ord.entity,record);
  remaining:=ord.planned-finished;
  IF remaining<=0 THEN RAISE EXCEPTION 'stockFinish.allDone: %',trim_scale(ord.planned); END IF;
  IF quantity>remaining THEN RAISE EXCEPTION 'stockFinish.tooMany: %',trim_scale(remaining); END IF;
  -- For how many the cost so far was: as the person says, or all that are still to finish.
  divisor:=coalesce(used,remaining);
  IF divisor<quantity OR divisor>remaining THEN RAISE EXCEPTION 'stockFinish.usedFor: % %',trim_scale(quantity),trim_scale(remaining); END IF;
  -- Parts taken for the order whose cost is not in the journal yet, or stands there without the order's name.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record)
        AND m.effect IN ('issue','return') AND m.item_id<>ALL(kinds) AND (o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.partsWait'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.role_id)=(t,e,c,coalesce(o.entry_id,r.entry_id),'northstar.ledger:role.cost_of_sales')
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record) AND m.effect='issue' AND m.item_id<>ALL(kinds)
        AND NOT EXISTS (SELECT FROM platform.ledger_dimension_sets d WHERE (d.tenant_id,d.environment_id,d.company_id,d.set_id)=(t,e,c,l.dimension_set_id)
          AND d.members @> '[{"dimensionId":"costObject"}]') AND coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockFinish.partsUnnamed'; END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY[made]) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
  SELECT array_agg(DISTINCT h.currency) FILTER (WHERE h.net<>0),max(h.last_day),coalesce(sum(h.net),0) INTO currencies,latest,held
    FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h;
  IF cardinality(currencies)>1 THEN RAISE EXCEPTION 'stockFinish.currencies: %',array_to_string(currencies,', '); END IF;
  IF currencies IS NULL OR held<=0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  -- Tax on a bill that names the record: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,ord.entity,record,kinds) l JOIN platform.document_tax_assessments x
      ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0
        AND NOT (l.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.source_entity_id,b.source_record_id,b.split)=(t,e,c,l.source_type,l.source_id,'bill')))
      GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;
  IF day<latest THEN RAISE EXCEPTION 'stockFinish.beforeCost: %',latest; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=currencies[1];
  -- Each account by itself, half up on its size: the last goods take exactly what each still holds.
  WITH part AS (SELECT h.*,round(h.net*quantity/divisor) AS share FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h WHERE h.net<>0)
  SELECT coalesce(sum(share),0),jsonb_agg(jsonb_build_object('code',code,'label',label,'held',net::text,'share',share::text)
        ||north_star_internal.ledger_dimension_split(members)-'costObject' ORDER BY code COLLATE "C",members::text COLLATE "C"),
      jsonb_agg(jsonb_build_object('accountId',account_id,'roleId',role_id,'side',CASE WHEN share>0 THEN 'C' ELSE 'D' END,'amount',abs(share)::bigint)
        ||north_star_internal.ledger_dimension_split(members) ORDER BY code COLLATE "C",members::text COLLATE "C") FILTER (WHERE share<>0)
    INTO amount,accounts,legs FROM part;
  IF amount<0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  IF amount>0 THEN legs:=jsonb_build_array(jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',amount::bigint))||legs;
  ELSE legs:='[]'; END IF;
  missing:=north_star_internal.stock_finish_short(released,c,ord.entity,record);
  other:=north_star_internal.stock_finish_other(c,ord.entity,record,kinds);
  plan:=jsonb_build_object('act','finish','company',c,'entity',ord.entity,'record',record,'item',made,'quantity',trim_scale(quantity)::text,
    'planned',trim_scale(ord.planned)::text,'finished',trim_scale(finished)::text,'remaining',trim_scale(remaining)::text,'usedFor',trim_scale(divisor)::text,'short',missing,'other',other,'currency',currencies[1],'scale',scale,
    'held',held::text,'amount',amount::text,'left',(held-amount)::text,'date',day,'accounts',accounts,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0334's cents of a later cost for each movement that is gone; those of a bill's price
-- difference stand in its own fact, for each line and either way.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_taken_keep() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.stock_cost_additions; share record; carried jsonb:='{}'; one record; BEGIN
  FOR a IN SELECT x.* FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id) IN
      (SELECT DISTINCT n.tenant_id,n.environment_id,n.company_id,n.addition_id FROM added n) LOOP
    IF a.undoes IS NOT NULL THEN
      INSERT INTO platform.stock_cost_taken(tenant_id,environment_id,company_id,addition_id,movement_id,minor)
        SELECT k.tenant_id,k.environment_id,k.company_id,a.addition_id,k.movement_id,-k.minor FROM platform.stock_cost_taken k
          WHERE (k.tenant_id,k.environment_id,k.company_id,k.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.undoes);
      CONTINUE; END IF;
    -- What finished goods gather stands on goods that just came in: nothing of it is gone.
    CONTINUE WHEN a.split NOT IN ('value','quantity','typed','bill');
    carried:='{}';
    FOR share IN SELECT n.movement_id,m.item_id,n.share_minor FROM added n JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        WHERE n.addition_id=a.addition_id AND (n.share_minor>0 OR a.split='bill') LOOP
      SELECT carried||coalesce(jsonb_object_agg(g->>'movement',((g->>'part')::numeric+coalesce((carried->>(g->>'movement'))::numeric,0))::text),'{}') INTO carried
        FROM jsonb_array_elements(north_star_internal.stock_cost_trace(a.company_id,share.movement_id,share.item_id,abs(share.share_minor))->'gone') g; END LOOP;
    IF a.split='bill' THEN
      FOR one IN SELECT array_agg(m.movement_id ORDER BY m.movement_id) AS ids,array_agg(z.part::numeric ORDER BY m.movement_id) AS parts,(g.j->>'amount')::bigint AS amount
          FROM jsonb_array_elements(a.gone) g(j) JOIN jsonb_each_text(carried) z(taken,part) ON true JOIN platform.inventory_movement_facts m
            ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(a.tenant_id,a.environment_id,a.company_id,z.taken::uuid)
          WHERE (m.cost_object_entity_id,m.cost_object_record_id::text)=(g.j->>'entity',g.j->>'record')
            AND coalesce(north_star_internal.stock_mark(a.company_id,m.movement_id),'[]')=coalesce(g.j->'dimensions','[]') GROUP BY g.j LOOP
        INSERT INTO platform.stock_cost_taken(tenant_id,environment_id,company_id,addition_id,movement_id,minor)
          SELECT a.tenant_id,a.environment_id,a.company_id,a.addition_id,i,sign(one.amount)*v
            FROM unnest(one.ids,north_star_internal.stock_cost_allocate(abs(one.amount),one.parts)) x(i,v) WHERE v<>0; END LOOP;
      CONTINUE; END IF;
    -- The entry's own cents of each record, over its movements.
    FOR one IN SELECT array_agg(m.movement_id ORDER BY m.movement_id) AS ids,array_agg(z.part::numeric ORDER BY m.movement_id) AS parts,
          (SELECT sum(l.amount) FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
              (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.side,l.role_id)=(a.tenant_id,a.environment_id,a.company_id,a.entry_id,'D','northstar.ledger:role.cost_of_sales')
              AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id::text))) AS amount
        FROM jsonb_each_text(carried) z(taken,part) JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(a.tenant_id,a.environment_id,a.company_id,z.taken::uuid)
        WHERE m.cost_object_record_id IS NOT NULL GROUP BY m.cost_object_entity_id,m.cost_object_record_id LOOP
      CONTINUE WHEN one.amount IS NULL;
      INSERT INTO platform.stock_cost_taken(tenant_id,environment_id,company_id,addition_id,movement_id,minor)
        SELECT a.tenant_id,a.environment_id,a.company_id,a.addition_id,i,v FROM unnest(one.ids,north_star_internal.stock_cost_allocate(one.amount,one.parts)) x(i,v) WHERE v<>0; END LOOP; END LOOP;
  RETURN NULL; END $$;

-- 0338's proof of a mark that was copied, or this one: goods whose price a bill corrects
-- were booked for it when they went. The claim made for this very entry names their items.
ALTER FUNCTION north_star_internal.ledger_mark_copied(uuid,text,jsonb,jsonb) RENAME TO ledger_mark_copied_before_bill_price;
CREATE FUNCTION north_star_internal.ledger_mark_copied(company uuid,kind text,provenance jsonb,member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.ledger_mark_copied_before_bill_price(company,kind,provenance,member)
    OR (kind='posting' AND provenance->>'reasonCode'='openItem.issue' AND member->>'dimensionId'<>'costObject' AND EXISTS (
      SELECT FROM platform.bill_clearing_claims q CROSS JOIN LATERAL jsonb_array_elements_text(q.taken_from) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_items(company,i::uuid) kept(item)
        JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(q.tenant_id,q.environment_id,q.company_id,kept.item)
        WHERE (q.tenant_id,q.environment_id,q.company_id,q.entity_id,q.record_id,q.reason_code,q.claimed_xact)=(north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(),company,provenance->>'sourceTypeId',(provenance->>'recordId')::uuid,'openItem.issue',pg_current_xact_id())
          AND north_star_internal.stock_mark(company,m.movement_id) @> jsonb_build_array(member)))
$$;

-- 0338's accounts of a credited bill's lines. The entry of a bill at another price is not its lines: said by its own name.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_credited_roles(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; names jsonb; billed uuid; entry uuid;
  payable boolean := item->>'direction' = 'payable'; issued jsonb; rule jsonb; chosen text; col text; lines jsonb; taken jsonb; ours jsonb; books jsonb; minor smallint;
  assessed uuid; BEGIN
  IF credits IS NULL THEN RETURN facts; END IF;
  names := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    names#>>ARRAY['at', credits->>'invoiceRelationId'], names->>'table') INTO billed USING t, e, item_id, company;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id, a.environment_id, a.company_id, a.entry_id, a.split) = (t, e, company, entry, 'bill')) THEN
    RAISE EXCEPTION 'openItemPost.creditOtherPrice'; END IF;
  issued := north_star_internal.open_item_issued_under(company, invoice->>'entityId', billed);
  rule := issued->'counterRole';
  IF rule IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  chosen := rule->>'lineRoleFieldId';
  names := north_star_internal.open_item_credit_names(storage, invoice#>>'{lines,entityId}');
  IF chosen IS NOT NULL THEN
    -- A design put back since may no longer name the field; its column stays.
    col := coalesce(names#>>ARRAY['at', chosen], north_star_internal.open_item_credit_names(
      north_star_internal.ledger_release_projection((issued->>'releaseId')::uuid, 'northstar.compiler:projection-family.storage-target'),
      invoice#>>'{lines,entityId}')#>>ARRAY['at', chosen]);
    IF col IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF; END IF;
  EXECUTE format('SELECT coalesce(jsonb_object_agg(l.record_id::text, jsonb_build_object(''amount'', l.%I::text,
        ''role'', CASE WHEN $5::text IS NULL THEN $6 ELSE to_jsonb(l)->>$5 END)), ''{}'') FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.%I,l.legal_entity_id)=($1,$2,$3,$4) AND l.archived_at IS NULL',
    names#>>ARRAY['at', invoice#>>'{lines,amountFieldId}'], names->>'table', names#>>ARRAY['at', invoice#>>'{lines,relationId}'])
    INTO lines USING t, e, billed, company, col, rule->>'defaultRoleId';
  assessed := north_star_internal.tax_live_assessment(company, invoice->>'entityId', billed);
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_entries x JOIN platform.ledger_currencies c USING (currency_code)
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
  -- Tax nobody claims back is part of what a supplier's line cost.
  SELECT jsonb_object_agg(role, amount) INTO ours FROM (
    SELECT coalesce(l.value->>'role', '') AS role, north_star_internal.ledger_minor_units(sum((l.value->>'amount')::numeric
        + CASE WHEN payable THEN coalesce((SELECT sum(p.non_recoverable) FROM platform.document_tax_line_components p
            WHERE (p.tenant_id, p.environment_id, p.assessment_id, p.line_id) = (t, e, assessed, l.key::uuid)), 0) ELSE 0 END), minor) AS amount
      FROM jsonb_each(lines) l GROUP BY 1) s WHERE amount <> 0;
  SELECT jsonb_object_agg(role_id, amount) INTO books FROM (
    SELECT l.role_id, sum(CASE l.side WHEN CASE WHEN payable THEN 'D' ELSE 'C' END THEN l.amount ELSE -l.amount END)::bigint AS amount FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, entry)
        AND l.role_id NOT IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable', 'northstar.ledger:role.tax_recoverable') GROUP BY 1) s;
  IF ours IS DISTINCT FROM books THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %I::text), ''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    names#>>ARRAY['at', credits->>'lineRelationId'], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}'])
    INTO taken USING t, e, item_id, company;
  -- The asset register keeps what a machine cost by itself, whether it is registered
  -- already or later: its account is never lowered beside it.
  IF EXISTS (SELECT FROM jsonb_each_text(taken) l WHERE lines#>>ARRAY[l.value, 'role'] = 'northstar.ledger:role.fixed_asset') THEN
    -- Only the sentence asks the register: a sold or scrapped asset is never withdrawn,
    -- and its number is told to who may see the register.
    RAISE EXCEPTION 'openItemPost.creditAssetLine: %', (SELECT CASE WHEN bool_or(a.disposed_on IS NOT NULL) THEN 'disposed'
        WHEN NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
          OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')) THEN 'ask'
        ELSE coalesce(string_agg('#' || n.asset_number, ', ' ORDER BY n.asset_number), '') END
      FROM platform.fixed_assets a LEFT JOIN platform.fixed_asset_numbers n USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (t, e, company, entry) AND a.withdrawn_at IS NULL); END IF;
  -- A line of another invoice keeps the credit's own role; the plan refuses it.
  RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('role',
        coalesce(lines#>>ARRAY[taken->>(l->>'lineId'), 'role'], l->>'role')) ORDER BY n), '[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END $$;

-- 0261's guard. An arrival whose bill stands is kept by the bill, in its own words;
-- a take dated before a bill whose price counts, or before its void, names the bill.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_movement_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cost platform.stock_cost_additions; BEGIN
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
    SELECT a.* INTO cost FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id)
        AND s.stocked_minor<>0 AND a.accounting_date>north_star_internal.ledger_business_day(NEW.company_id,NEW.effective_at)
        -- The void of a cheaper bill gives the goods their cost again, from its own day.
        AND (north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id) OR (a.split='bill' AND a.undoes IS NOT NULL AND s.stocked_minor>0))
      ORDER BY a.accounting_date DESC,a.addition_id LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION '%: % %',CASE WHEN cost.split<>'bill' THEN 'stockCost.beforeCost' WHEN cost.undoes IS NULL THEN 'billPrice.beforeBill'
        ELSE 'billPrice.beforeVoid' END,cost.accounting_date,coalesce((SELECT north_star_internal.stock_cost_names(
        NEW.company_id,p.release_id,cost.source_entity_id,ARRAY[cost.source_record_id])->>cost.source_record_id::text
      FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(NEW.tenant_id,NEW.environment_id)),''); END IF; END IF;
  RETURN NEW; END $$;

-- 0261's guard of a bill whose charge is in stock; the difference of its own price goes with its void.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_source_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.ledger_entries x JOIN platform.stock_cost_additions a
        ON (a.tenant_id,a.environment_id,a.company_id,a.source_entry_id)=(x.tenant_id,x.environment_id,x.company_id,x.entry_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
        AND (x.entry_id=NEW.reverses_entry_id OR (NEW.reason_code='openItem.void' AND x.reason_code='openItem.issue'
          AND (x.source_type_id,x.record_id)=(NEW.source_type_id,NEW.record_id)))
        AND a.split<>'bill' AND north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id)) THEN RAISE EXCEPTION 'stockCost.sourceInUse'; END IF;
  RETURN NEW; END $$;

-- 0261's facts, a price difference marked: goods that go back take theirs along.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_facts(c uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('id',s.addition_id::text||':'||s.movement_id::text,'addition',s.addition_id,'movement',s.movement_id,
      'item',s.item_id,'effectiveAt',to_char(s.effective_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'recordedAt',to_char(s.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'currency',a.currency_code,
      'minorScale',a.minor_scale,'minorDelta',s.stocked_minor::text)
      ||CASE a.split WHEN 'bill' THEN '{"billPrice":true}'::jsonb ELSE '{}'::jsonb END ORDER BY s.effective_at,s.recorded_at,s.addition_id,s.movement_id)
    FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.stocked_minor<>0
$$;

-- 0309's check of every movement; all of an arrival that went back is worth what its bills say.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile_movements(c uuid)
 RETURNS TABLE(currency_code text, fact_minor bigint, asset_minor bigint, held_minor bigint, entitlement_minor bigint, clearing_minor bigint, first_movement uuid, difference bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AND m.reversal_of_movement_id IS NULL AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' AND m.reversal_of_movement_id IS NULL THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- COUNT-BOOKS-1: two lines for each difference, the debit first.
  differences AS (SELECT f.movement_id,f.entry,f.minor,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS credit_line
    FROM facts f WHERE f.effect IN ('count','correction','adjustment') AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn','count','correction','adjustment') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
      OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- SUPPLIER-CREDIT-1: goods sent back out of a receipt have their own journal,
  -- in their own order. Their settlement names them.
  sent AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS clearing_line
    FROM facts f JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id WHERE f.minor<>0),
  -- What is gone of one receipt line never passes its cents, and is all of them
  -- once every unit is gone.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    CROSS JOIN LATERAL (SELECT r.minor+north_star_internal.bill_price_on(c,r.movement_id) AS minor) worth
    GROUP BY 1,worth.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect IN ('count','correction','adjustment') AND (f.minor IS NULL OR (f.minor<>0 AND NOT EXISTS (
      SELECT FROM differences o JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL AND NOT north_star_internal.stock_opening_booked(c,f.transaction_id) THEN o.entry END
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 1 ELSE 0 END)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 0 ELSE 1 END)
      WHERE o.movement_id=coalesce(f.reverses,f.movement_id) AND o.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END,abs(f.minor))
        AND (x.role_id,x.side,x.amount)=(CASE WHEN north_star_internal.stock_opening_booked(c,f.transaction_id)
          THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END,CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id
    UNION ALL
    -- Goods sent back, or in again: the stock account against the clearing
    -- account their receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id JOIN facts o ON o.movement_id=f.reverses
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=coalesce(o.reverses,o.movement_id))
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(o.reverses,o.movement_id))
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses AND s.account_id=r.clearing_account_id
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor<0 THEN 'C' ELSE 'D' END,abs(f.minor))
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,CASE WHEN f.minor<0 THEN 'D' ELSE 'C' END,abs(f.minor)))))),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $function$;

-- 0261's check (named so in 0288); the lines of one bill share its one entry.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile_additions(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH added AS (SELECT a.currency_code AS code,sum(a.amount_minor)::bigint AS amount_minor,a.entry_id,sum(s.stocked_minor)::bigint AS stocked,
      sum(s.share_minor)::bigint AS shared,(array_agg(s.movement_id ORDER BY s.effective_at,s.recorded_at,s.movement_id))[1] AS movement,
      (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset'),0)
        FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(a.tenant_id,a.environment_id,a.company_id,a.entry_id)) AS booked
    FROM platform.stock_cost_additions a CROSS JOIN LATERAL (SELECT sum(h.share_minor) AS share_minor,sum(h.stocked_minor) AS stocked_minor,
        min(h.effective_at) AS effective_at,min(h.recorded_at) AS recorded_at,(array_agg(h.movement_id ORDER BY h.effective_at,h.recorded_at,h.movement_id))[1] AS movement_id
      FROM platform.stock_cost_shares h WHERE (h.tenant_id,h.environment_id,h.company_id,h.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.addition_id)) s
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    GROUP BY a.tenant_id,a.environment_id,a.company_id,a.currency_code,a.entry_id),
  per AS (SELECT code,sum(stocked)::bigint AS minor,(array_agg(movement) FILTER (WHERE stocked IS DISTINCT FROM booked OR shared IS DISTINCT FROM amount_minor))[1] AS wrong
    FROM added GROUP BY code)
  SELECT r.currency_code,r.fact_minor+coalesce(p.minor,0),r.asset_minor,r.held_minor,r.entitlement_minor,r.clearing_minor,
      coalesce(r.first_movement,p.wrong),r.difference+coalesce(p.minor,0)
    FROM north_star_internal.stock_books_reconcile_movements(c) r LEFT JOIN per p ON p.code=r.currency_code ORDER BY r.currency_code
$$;

-- 0347's list of the parts of a change that stay closed in the real sign-in, whole, and one row more.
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
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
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
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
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
      ('addLinkedStep','$.**.above')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- 0277's list of what a ready form writes in the real sign-in; not with this part.
CREATE OR REPLACE FUNCTION north_star_internal.staff_form_set_member(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(CASE member->>'kind'
    WHEN 'guardMove' THEN member->'requires'->>'kind'='signed'
    WHEN 'addDocumentField' THEN member->>'type'='signature'
    WHEN 'addBookingSlotTasks' THEN coalesce(jsonb_typeof(member->'choices'->'exchange')='object',false)
      OR coalesce(jsonb_typeof(member->'choices'->'stock')='object',false)
    WHEN 'declareStockCosts' THEN NOT member ? 'billPrice'
    ELSE member->>'kind'=ANY(ARRAY['addDateTimeField','addDocumentTemplateRevision','addField','addLineTable',
      'addLink','addRatePlanVersion','addRecordType','addTimeEntries','bindRatePlan','declareBookableResource',
      'declareBookingSlot','declareCustomerLink','declareDocumentGeneration','declareItemFlow',
      'declareJournalCostObject','declareLifecycle','declareLineStock','declareOpenItem',
      'declareOpenItemApplication','declareOpenItemPosting','declareStockCosts','limitBookingStates',
      'requireApproval','setTimeClockRules']) END, false)
$$;

-- The items of these arrivals, ascending, as every stock posting locks them.
CREATE FUNCTION north_star_internal.bill_price_lock(storage jsonb,c uuid,movements uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); tab text; BEGIN
  IF coalesce(cardinality(movements),0)=0 THEN RETURN; END IF;
  SELECT i->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') f JOIN jsonb_array_elements(storage->'entities') i
    ON i->>'entityId'=split_part(f->>'entityId',':',1)||':entity.item' WHERE f ? 'factStorage';
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id)=($1,$2) AND record_id=ANY($3)
    ORDER BY record_id FOR NO KEY UPDATE) held',tab) USING t,e,ARRAY(SELECT DISTINCT i FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,m.item_id) i
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(movements)); END $$;

-- Where the difference of each bill line goes, worked out from the stored facts
-- alone; null when every line says what its goods came in at. The review shows
-- it; the post works it out again under its locks, and the digest covers it.
CREATE FUNCTION north_star_internal.bill_price_plan(c uuid,day date,cur text,claims jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  coarse constant numeric:=100000000000000000000; whole constant numeric:=10000000000000000000000000000000000000000;
  l jsonb; r record; amount numeric; exact numeric; stocked numeric; trace jsonb; jobs jsonb; parts numeric[]; lines jsonb:='[]'; legs jsonb:='[]';
  total numeric; held numeric; cost uuid; scale smallint; low record; released uuid; live_sql text; live boolean; short boolean; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(claims) x WHERE x ? 'lineCostMinor') THEN RETURN NULL; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=cur;
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT DISTINCT i FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,m.item_id) i WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
        AND m.movement_id IN (SELECT (x->>'movementId')::uuid FROM jsonb_array_elements(claims) x WHERE x ? 'lineCostMinor'))) THEN
    RAISE EXCEPTION 'billPrice.notBooked'; END IF;
  FOR l IN SELECT x FROM jsonb_array_elements(claims) x WHERE x ? 'lineCostMinor' ORDER BY x->>'lineId' LOOP
    SELECT m.item_id,coalesce(x.accounting_date,m.business_day) AS came,(SELECT coalesce(sum(b.quantity_delta+coalesce((
          SELECT sum(z.quantity_delta) FROM platform.inventory_movement_facts z
            WHERE (z.tenant_id,z.environment_id,z.company_id,z.reversal_of_movement_id)=(t,e,c,b.movement_id)),0)),0)
        FROM platform.inventory_movement_facts b WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(t,e,c,m.movement_id)) AS back
      INTO STRICT r FROM platform.inventory_movement_facts m
      LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.stock_accounting_releases v USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=(t,e,c,coalesce(o.entry_id,v.entry_id))
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,(l->>'movementId')::uuid);
    -- Goods that went back first took their own part of the takes before them: as with freight, not guessed.
    IF r.back<>0 THEN RAISE EXCEPTION 'billPrice.goodsBack'; END IF;
    IF day<r.came THEN RAISE EXCEPTION 'billPrice.beforeGoods: % %',day,r.came; END IF;
    amount:=(l->>'lineCostMinor')::numeric-(l->>'clearingMinor')::numeric;
    trace:=north_star_internal.stock_cost_trace(c,(l->>'movementId')::uuid,r.item_id,abs(amount));
    -- 0261's rounding: half up on the exact share, on the size of the difference.
    exact:=div((trace->>'stays')::numeric+coarse/2,coarse);
    stocked:=div(2*exact+whole,2*whole);
    jobs:='[]';
    IF abs(amount)>stocked THEN
      -- What is gone, on the record each take named when its action counts costs there (0202), and for the marks it was booked with (0330).
      SELECT jsonb_agg(jsonb_build_object('entity',g.entity,'record',g.record)||CASE WHEN g.marks IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',g.marks) END
            ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST),
          array_agg(g.part ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST) INTO jobs,parts FROM (
        SELECT CASE WHEN tagged THEN m.cost_object_entity_id END AS entity,CASE WHEN tagged THEN m.cost_object_record_id END AS record,
            north_star_internal.stock_mark(c,m.movement_id) AS marks,sum((z->>'part')::numeric) AS part
          FROM jsonb_array_elements(trace->'gone') z JOIN platform.inventory_movement_facts m
            ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,(z->>'movement')::uuid)
          CROSS JOIN LATERAL (SELECT m.effect='issue' AND m.cost_object_record_id IS NOT NULL AND EXISTS (
            SELECT FROM platform.inventory_document_grants g
              CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
              WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,m.transaction_id)
                AND v->>'operationId'=g.operation_id AND v#>'{block,costObjectLink}' IS NOT NULL) AS tagged) named
          GROUP BY 1,2,3) g;
      IF jobs IS NULL THEN RAISE EXCEPTION 'billPrice.notBooked'; END IF;
      parts:=north_star_internal.stock_cost_allocate(abs(amount)-stocked,parts);
      SELECT jsonb_agg(j||jsonb_build_object('amount',(sign(amount)*parts[i])::bigint::text) ORDER BY i) INTO jobs FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i); END IF;
    lines:=lines||jsonb_build_object('lineId',l->'lineId','movementId',l->'movementId','item',r.item_id,'stands',trace->'stands','quantity',l->'quantity',
      'unit',l->'unit','receivedPrice',l->'receivedPrice','billPrice',l->'billPrice','amount',amount::bigint::text,
      'stocked',(sign(amount)*stocked)::bigint::text,'gone',jobs); END LOOP;
  SELECT sum((x->>'amount')::numeric),sum((x->>'stocked')::numeric) INTO total,held FROM jsonb_array_elements(lines) x;
  -- Cheaper than it came in: on no day from this one may the item be worth less than nothing.
  FOR low IN SELECT (x->>'stands')::uuid AS item,sum((x->>'stocked')::numeric) AS out FROM jsonb_array_elements(lines) x GROUP BY 1 HAVING sum((x->>'stocked')::numeric)<0 LOOP
    IF north_star_internal.stock_cost_lowest(c,low.item,day)+low.out<0 THEN RAISE EXCEPTION 'billPrice.belowZero: %',day; END IF; END LOOP;
  IF held<>0 THEN SELECT legs||jsonb_build_object('accountId',s.asset_account,'roleId','northstar.ledger:role.inventory_asset','qualifier',NULL,
      'side',CASE WHEN held>0 THEN 'D' ELSE 'C' END,'amount',abs(held)::bigint::text) INTO legs
    FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) x WHERE x->'gone'<>'[]') THEN
    SELECT cost_account INTO cost FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    IF NOT FOUND THEN RAISE EXCEPTION 'billPrice.noCostOfSales'; END IF;
    SELECT legs||coalesce(jsonb_agg(jsonb_build_object('accountId',cost,'roleId','northstar.ledger:role.cost_of_sales','qualifier',NULL,
        'side',CASE WHEN g.minor>0 THEN 'D' ELSE 'C' END,'amount',abs(g.minor)::bigint::text)||CASE WHEN g.record IS NULL THEN '{}'::jsonb
          ELSE jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',g.entity,'recordId',g.record)) END
          ||CASE WHEN g.marks IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',g.marks) END
        ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST),'[]') INTO legs
      FROM (SELECT j->>'entity' AS entity,j->>'record' AS record,j->'dimensions' AS marks,sum((j->>'amount')::numeric) AS minor
        FROM jsonb_array_elements(lines) x CROSS JOIN LATERAL jsonb_array_elements(x->'gone') j GROUP BY 1,2,3 HAVING sum((j->>'amount')::numeric)<>0) g; END IF;
  -- Finished goods took their record's cost into stock (0288): a cheaper bill can take off only what is left on it. Its guard says so at the press, this before it.
  FOR low IN SELECT f.order_entity_id AS entity,f.order_record_id AS record,f.made,sum((j->>'amount')::numeric) AS less FROM (
        SELECT x.order_entity_id,x.order_record_id,array_agg(DISTINCT i) AS made FROM platform.stock_finishes x CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,x.item_id) i
          WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.addition_id IS NOT NULL AND north_star_internal.stock_cost_standing(c,x.addition_id)
            AND x.order_record_id::text IN (SELECT y->>'record' FROM jsonb_array_elements(lines) z CROSS JOIN LATERAL jsonb_array_elements(z->'gone') y) GROUP BY 1,2) f
      JOIN jsonb_array_elements(lines) x ON (x->>'stands')::uuid<>ALL(f.made) CROSS JOIN LATERAL jsonb_array_elements(x->'gone') j
      WHERE (j->>'entity',j->>'record')=(f.order_entity_id,f.order_record_id::text) GROUP BY 1,2,3 HAVING sum((j->>'amount')::numeric)<0 LOOP
    SELECT coalesce(sum(h.net),0)+low.less<0 INTO short FROM north_star_internal.stock_finish_held(c,low.entity,low.record,low.made) h WHERE (h.account_id,h.currency)=(cost,cur);
    IF short THEN RAISE EXCEPTION 'billPrice.finishedSince'; END IF; END LOOP;
  -- A record its part would be booked on must still be there: said here, before the yes.
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  FOR low IN SELECT DISTINCT j->>'entity' AS entity,(j->>'record')::uuid AS record FROM jsonb_array_elements(lines) x
      CROSS JOIN LATERAL jsonb_array_elements(x->'gone') j WHERE j->>'record' IS NOT NULL AND j->>'amount'<>'0' LOOP
    live_sql:=north_star_internal.ledger_cost_target_sql(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects',
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),c,low.entity);
    live:=false;
    IF live_sql IS NOT NULL THEN EXECUTE 'SELECT EXISTS ('||live_sql||')' INTO live USING t,e,c,low.record; END IF;
    IF NOT live THEN RAISE EXCEPTION 'billPrice.recordUnavailable'; END IF; END LOOP;
  RETURN jsonb_build_object('currency',cur,'scale',scale,'date',day,'amount',total::bigint::text,'stocked',held::bigint::text,'lines',lines,'legs',legs); END $$;

-- The facts of an issued bill's difference, one for each line, in its own entry.
-- The dearer lines stand first in an item's book: beside each other no line leaves
-- it below zero on the way.
CREATE FUNCTION north_star_internal.bill_price_book(released uuid,operation text,c uuid,entity text,record uuid,grant_key uuid,plan jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; entry platform.ledger_entries; ids uuid[]; l record; at timestamptz:=date_trunc('milliseconds',clock_timestamp()); BEGIN
  SELECT * INTO STRICT g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  SELECT x.* INTO STRICT entry FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=(t,e,c,entity,record,'openItem.issue',grant_key);
  SELECT array_agg(v ORDER BY v) INTO ids FROM (SELECT gen_random_uuid() AS v FROM jsonb_array_elements(plan->'lines')) x;
  FOR l IN SELECT x,row_number() OVER (ORDER BY (x->>'stocked')::numeric DESC,x->>'lineId') AS n FROM jsonb_array_elements(plan->'lines') x ORDER BY n LOOP
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,source_record_id,
        source_entry_id,source_line_number,currency_code,minor_scale,amount_minor,split,bill_line_id,gone,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      SELECT t,e,c,ids[l.n],released,operation,entity,record,entry.entry_id,min(k.line_number),entry.currency_code,(plan->>'scale')::smallint,
          (l.x->>'amount')::bigint,'bill',(l.x->>'lineId')::uuid,l.x->'gone',entry.entry_id,entry.accounting_date,g.principal_id,g.invocation_id,at
        FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines k
          ON (k.tenant_id,k.environment_id,k.company_id,k.entry_id,k.account_id,k.side)=(t,e,c,entry.entry_id,r.clearing_account_id,'D')
        WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,(l.x->>'movementId')::uuid);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,ids[l.n],(l.x->>'movementId')::uuid,(l.x->>'stands')::uuid,(l.x->>'amount')::bigint,(l.x->>'stocked')::bigint,p.effective_at,greatest(at,p.recorded_at)
        FROM north_star_internal.stock_cost_place(c,(l.x->>'stands')::uuid) p; END LOOP; END $$;

-- What a void asks of a bill whose difference is in stock: the rules of 0261's
-- undo, on the day of the void.
CREATE FUNCTION north_star_internal.bill_price_void_ready(c uuid,entry uuid,day date) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); ours uuid[]; BEGIN
  SELECT array_agg(a.addition_id) INTO ours FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.split)=(t,e,c,entry,'bill');
  IF ours IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(ours) AND s.stocked_minor<>0
        AND m.effect='mergeOut' AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN RAISE EXCEPTION 'billPrice.mergedSince'; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(ours) AND s.stocked_minor<>0
        AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0
        AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
        AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'billPrice.stockLeftSince'; END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT s.item_id FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(ours))) THEN RAISE EXCEPTION 'billPrice.notBooked'; END IF;
  IF EXISTS (SELECT FROM (SELECT s.item_id,sum(s.stocked_minor) AS added FROM platform.stock_cost_shares s
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.addition_id=ANY(ours) GROUP BY 1) z
      WHERE z.added>0 AND north_star_internal.stock_cost_lowest(c,z.item_id,day)<z.added) THEN RAISE EXCEPTION 'billPrice.voidLeavesLess'; END IF; END $$;

-- The exact mirror of those facts, in the entry of the void.
CREATE FUNCTION north_star_internal.bill_price_unbook(released uuid,operation text,c uuid,original uuid,grant_key uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; entry platform.ledger_entries; ids uuid[]; a record; at timestamptz:=date_trunc('milliseconds',clock_timestamp()); BEGIN
  SELECT array_agg(v ORDER BY v) INTO ids FROM (SELECT gen_random_uuid() AS v FROM platform.stock_cost_additions x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.split)=(t,e,c,original,'bill')) y;
  IF ids IS NULL THEN RETURN; END IF;
  SELECT * INTO STRICT g FROM platform.open_item_approval_grants x WHERE (x.tenant_id,x.environment_id,x.grant_id)=(t,e,grant_key);
  SELECT x.* INTO STRICT entry FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.reason_code,d.grant_id)=(t,e,c,'openItem.void',grant_key);
  FOR a IN SELECT x.*,s.movement_id,s.item_id,s.share_minor,s.stocked_minor,row_number() OVER (ORDER BY s.stocked_minor,x.bill_line_id) AS n
      FROM platform.stock_cost_additions x JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.split)=(t,e,c,original,'bill') ORDER BY n LOOP
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,source_record_id,
        source_entry_id,source_line_number,currency_code,minor_scale,amount_minor,split,bill_line_id,gone,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      VALUES(t,e,c,ids[a.n],a.addition_id,released,operation,a.source_entity_id,a.source_record_id,a.source_entry_id,a.source_line_number,a.currency_code,
        a.minor_scale,-a.amount_minor,'bill',a.bill_line_id,(SELECT coalesce(jsonb_agg(j||jsonb_build_object('amount',(-(j->>'amount')::bigint)::text) ORDER BY i),'[]')
          FROM jsonb_array_elements(a.gone) WITH ORDINALITY x(j,i)),entry.entry_id,entry.accounting_date,g.principal_id,g.invocation_id,at);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,ids[a.n],a.movement_id,a.item_id,-a.share_minor,-a.stocked_minor,p.effective_at,greatest(at,p.recorded_at)
        FROM north_star_internal.stock_cost_place(c,a.item_id) p; END LOOP; END $$;

-- Whoever writes: a price difference comes and goes with its bill's own entry, never by "Undo cost added to stock".
CREATE FUNCTION north_star_internal.bill_price_with_its_bill() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF (NEW.split='bill') IS DISTINCT FROM EXISTS (SELECT FROM platform.ledger_entries x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.source_type_id,x.record_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entry_id,NEW.source_entity_id,NEW.source_record_id)
        AND x.reason_code=CASE WHEN NEW.undoes IS NULL THEN 'openItem.issue' ELSE 'openItem.void' END) THEN
    RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  RETURN NEW; END $$;
-- Its name comes after standing_never_a_person: that no robot stands there is asked first.
CREATE TRIGGER with_its_bill_price BEFORE INSERT ON platform.stock_cost_additions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_price_with_its_bill();

-- "Undo cost added to stock" neither offers nor plans one (0299, 0261; their bodies unchanged).
ALTER FUNCTION north_star_internal.stock_cost_undo_plan(uuid,text,uuid,uuid) RENAME TO stock_cost_undo_plan_added;
CREATE FUNCTION north_star_internal.stock_cost_undo_plan(c uuid,entity text,record uuid,addition uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF north_star_internal.bill_price_addition(c,addition) THEN RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  RETURN north_star_internal.stock_cost_undo_plan_added(c,entity,record,addition); END $$;
ALTER FUNCTION platform.stock_cost_review(uuid,text,uuid,jsonb) RENAME TO stock_cost_review_added;
ALTER FUNCTION platform.stock_cost_review_added(uuid,text,uuid,jsonb) SET SCHEMA north_star_internal;
CREATE FUNCTION platform.stock_cost_review(released uuid,operation text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE answer jsonb:=north_star_internal.stock_cost_review_added(released,operation,record,args); BEGIN
  IF NOT answer ? 'additions' THEN RETURN answer; END IF;
  RETURN answer||jsonb_build_object('additions',(SELECT coalesce(jsonb_agg(x ORDER BY n),'[]') FROM jsonb_array_elements(answer->'additions') WITH ORDINALITY y(x,n)
    WHERE jsonb_typeof(x)='object' AND NOT EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.addition_id,a.split)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),(x->>'addition')::uuid,'bill')))); END $$;
REVOKE ALL ON FUNCTION platform.stock_cost_review(uuid,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_cost_review(uuid,text,uuid,jsonb) TO north_star_runtime;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='north_star_internal'
      AND (p.proname LIKE 'bill\_price\_%' OR p.proname IN ('ledger_mark_copied','ledger_mark_copied_before_bill_price','stock_cost_undo_plan','stock_cost_undo_plan_added','stock_cost_review_added')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,north_star_runtime,north_star_module_runtime',f); END LOOP; END $$;
