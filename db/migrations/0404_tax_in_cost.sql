-- TAX-IN-COST-1. Tax a company does not claim back is part of what the goods cost
-- (IAS 2.11, ASPE 3031; ADR-0093 section 3, amendment of 2026-12-28).
--
-- An expense, own equipment and a job have it already: the tax evidence freezes each
-- line's own share (0085, 0317) and the plan adds it to the line. Here a line for goods
-- that arrived does the same, by the one road a price difference takes (0348): one fact
-- for each line, the difference in price and the tax together. No second method, no choice.
-- Tax that is claimed back stands on its own account and stops nothing.
--
-- Another price and a part of an arrival keep asking for the design's choice and the two
-- rights of 0348. Tax asks for neither: whoever may issue the bill may issue it with tax,
-- and reads where it goes only with the right to read what the goods cost.
--
-- Locks as in 0348: the items before the order and the arrivals. No table, column, role,
-- right or grant. Settlements keep the tax where 0174 made room for it.

-- Each line's tax that is not claimed back, on its claim. A claim without any is
-- returned as it came. `lineCostMinor` stands where the line costs the goods something else
-- than they came in at; a cheaper price and the tax can also cancel out.
CREATE FUNCTION north_star_internal.bill_tax_claims(claims jsonb,allocations jsonb,cur text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN coalesce(allocations,'[]')='[]'::jsonb THEN claims ELSE (
    SELECT jsonb_agg(CASE WHEN tax.minor=0 THEN c ELSE (c-'lineCostMinor')||jsonb_build_object('taxMinor',tax.minor::text)
        ||CASE WHEN line.cost+tax.minor=(c->>'clearingMinor')::bigint THEN '{}'::jsonb
          ELSE jsonb_build_object('lineCostMinor',(line.cost+tax.minor)::text) END END ORDER BY n)
      FROM jsonb_array_elements(claims) WITH ORDINALITY x(c,n)
      CROSS JOIN LATERAL (SELECT coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint AS cost) line
      CROSS JOIN LATERAL (SELECT CASE WHEN coalesce(sum((a->>'nonRecoverable')::numeric),0)=0 THEN 0 ELSE north_star_internal.ledger_minor_units(
            sum((a->>'nonRecoverable')::numeric),(SELECT minor_unit FROM platform.ledger_currencies WHERE currency_code=cur)) END AS minor
          FROM jsonb_array_elements(allocations) a WHERE a->>'lineId'=c->>'lineId') tax) END
$$;

-- Whether this person may read what every one of these arrivals cost (0261's one rule).
CREATE FUNCTION north_star_internal.bill_cost_told(c uuid,movements uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH may AS MATERIALIZED (SELECT north_star_internal.stock_cost_readable(c,p.release_id) AS ops FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()))
  SELECT coalesce((SELECT cardinality(may.ops)>0 AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.movement_id=ANY(movements) AND m.effect='receive' AND m.operation_id<>ALL(may.ops)) FROM may),false)
$$;

-- What a person is told of a plan, after its digest is made: the digest covers the whole
-- entry, whoever reads it. Without the right to read what these goods cost (0261's one rule)
-- there is no split, only one row with what the bill adds to the goods. With it, but not the
-- right to read the record a take named, the amount without the record.
CREATE FUNCTION north_star_internal.bill_plan_told(plan jsonb,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); released uuid; closed jsonb; BEGIN
  IF NOT plan ? 'priceDifference' THEN RETURN plan; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF NOT north_star_internal.bill_cost_told(company,ARRAY(SELECT (l->>'movementId')::uuid FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l)) THEN
    RETURN (plan-'priceDifference')||jsonb_build_object('legs',(SELECT coalesce(jsonb_agg(l ORDER BY n),'[]') FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n)
        WHERE l->>'roleId' NOT IN ('northstar.ledger:role.inventory_asset','northstar.ledger:role.cost_of_sales'))
      ||jsonb_build_array(jsonb_build_object('goodsOfTheBill',true,'side','D','amount',plan#>'{priceDifference,amount}'))); END IF;
  SELECT coalesce(jsonb_agg(DISTINCT g->>'entity'),'[]') INTO closed FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l CROSS JOIN LATERAL jsonb_array_elements(l->'gone') g
    WHERE g->>'entity' IS NOT NULL AND north_star_internal.ledger_cost_target_sql(
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects',
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),company,g->>'entity') IS NULL;
  IF closed='[]' THEN RETURN plan; END IF;
  RETURN plan||jsonb_build_object('legs',(SELECT jsonb_agg(CASE WHEN closed ? (l#>>'{costObject,entityId}') THEN (l-'costObject')||'{"recordClosed":true}' ELSE l END ORDER BY n)
      FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n)),
    'priceDifference',(plan->'priceDifference')||jsonb_build_object('lines',(SELECT jsonb_agg(l||jsonb_build_object('gone',(
        SELECT coalesce(jsonb_agg(CASE WHEN closed ? (g->>'entity') THEN g||'{"entity":null,"record":null,"recordClosed":true}' ELSE g END ORDER BY m),'[]')
          FROM jsonb_array_elements(l->'gone') WITH ORDINALITY y(g,m))) ORDER BY n) FROM jsonb_array_elements(plan#>'{priceDifference,lines}') WITH ORDINALITY x(l,n)))); END $$;

-- 0348's comparison: a part of an arrival may be billed with sales tax too, and a second
-- bill may take the rest. Goods sent back later stand on one of the two (below).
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
    IF grp.billed<>grp.open_quantity AND (NOT follows OR grp.billed>grp.open_quantity) THEN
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

-- 0348's plan; each line costs the goods its price and its tax that is not claimed back.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claim_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=north_star_internal.bill_tax_claims(facts->'billClaims',facts->'allocations',facts->>'currency'); saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb;
  taxes jsonb; unclaimed bigint; difference jsonb; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF (components<>'[]'::jsonb AND NOT binding ? 'tax')
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
  SELECT sum((c->>'taxMinor')::bigint) INTO unclaimed FROM jsonb_array_elements(claims) c;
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
  IF unclaimed IS NOT NULL AND difference IS NOT NULL THEN
    difference:=difference || jsonb_build_object('lines',(SELECT jsonb_agg(l || CASE WHEN x ? 'taxMinor' THEN jsonb_build_object('tax',x->'taxMinor')
        ELSE '{}'::jsonb END ORDER BY n) FROM jsonb_array_elements(difference->'lines') WITH ORDINALITY y(l,n)
      JOIN jsonb_array_elements(claims) x ON x->>'lineId'=l->>'lineId')); END IF;
  -- The approver confirms the claims through the digest only. The runtime's
  -- review shows the ledger legs, never the receipts, splits or balances; the
  -- post settles from its own locked facts.
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control))
    || CASE WHEN difference IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('priceDifference',difference-'legs') END
    || CASE WHEN unclaimed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taxInCost',unclaimed::text) END;
  RETURN plan || jsonb_build_object('postingDigest',
    encode(sha256(convert_to((plan || jsonb_build_object('claims',claims))::text,'UTF8')),'hex')); END $$;

-- 0348's claim of the cleared arrivals. The items are locked for tax as for a price, and
-- the settlement keeps the two apart.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claimed(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; taxed jsonb; claims jsonb; BEGIN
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
    taxed := north_star_internal.open_item_assessed_tax(item->>'entityId',item_id,company,g.invocation_id);
    PERFORM north_star_internal.bill_price_lock(storage,company,ARRAY(SELECT (c->>'movementId')::uuid
      FROM jsonb_array_elements(north_star_internal.bill_tax_claims(facts->'billClaims',taxed->'allocations',facts->>'currency')) c WHERE c ? 'lineCostMinor'));
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    claims := north_star_internal.bill_tax_claims(facts->'billClaims',taxed->'allocations',facts->>'currency');
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts || taxed-'components',taxed->'components');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,taken_from,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
          CASE WHEN plan ? 'priceDifference' THEN (SELECT jsonb_agg(DISTINCT l->'item') FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l)
            -- And each record that nothing but tax goes to: the take names it, nobody chose it.
            || (SELECT coalesce(jsonb_agg(r ORDER BY r::text COLLATE "C"),'[]') FROM (SELECT jsonb_build_object('entity',took->'entity','record',took->'record') AS r
              FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l CROSS JOIN LATERAL jsonb_array_elements(l->'gone') took
              WHERE took->>'record' IS NOT NULL GROUP BY 1 HAVING bool_and(l->>'receivedPrice' IS NULL)) alone) END,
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
        coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint-(c->>'clearingMinor')::bigint-coalesce(c->>'taxMinor','0')::bigint,
        coalesce(c->>'taxMinor','0')::bigint
      FROM jsonb_array_elements(claims) c ORDER BY c->>'lineId';
    IF plan ? 'priceDifference' THEN
      PERFORM north_star_internal.bill_price_book(released,operation,company,item->>'entityId',item_id,grant_key,plan->'priceDifference'); END IF; END IF; END $$;

-- 0348's plan of where each line's difference goes. What only another price needs is asked
-- only of a line with another price: the paper keeps its own day, goods that went back
-- before it are left out by the trace, and a take's record is there or archived as it is.
CREATE OR REPLACE FUNCTION north_star_internal.bill_price_plan(c uuid,day date,cur text,claims jsonb) RETURNS jsonb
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
    IF r.back<>0 AND l->>'receivedPrice' IS NOT NULL THEN RAISE EXCEPTION 'billPrice.goodsBack'; END IF;
    IF day<r.came AND l->>'receivedPrice' IS NOT NULL THEN RAISE EXCEPTION 'billPrice.beforeGoods: % %',day,r.came; END IF;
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
      CROSS JOIN LATERAL jsonb_array_elements(x->'gone') j WHERE j->>'record' IS NOT NULL AND j->>'amount'<>'0' AND x->>'receivedPrice' IS NOT NULL LOOP
    live_sql:=north_star_internal.ledger_cost_target_sql(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects',
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),c,low.entity);
    live:=false;
    IF live_sql IS NOT NULL THEN EXECUTE 'SELECT EXISTS ('||live_sql||')' INTO live USING t,e,c,low.record; END IF;
    IF NOT live THEN RAISE EXCEPTION 'billPrice.recordUnavailable'; END IF; END LOOP;
  RETURN jsonb_build_object('currency',cur,'scale',scale,'date',day,'amount',total::bigint::text,'stocked',held::bigint::text,'lines',lines,'legs',legs); END $$;

-- 0348's proof that each line's settled difference is one fact of the same entry, whole.
CREATE OR REPLACE FUNCTION north_star_internal.bill_price_agrees(c uuid,claim uuid,entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM (SELECT s.bill_line_id AS line,s.movement_id AS movement,s.price_variance_minor::numeric+s.tax_variance_minor AS minor
      FROM platform.bill_clearing_settlements s WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,claim) AND s.price_variance_minor::numeric+s.tax_variance_minor<>0) settled
    FULL JOIN (SELECT a.bill_line_id AS line,h.movement_id AS movement,h.share_minor::numeric AS minor
      FROM platform.stock_cost_additions a LEFT JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.split)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entry,'bill')
        AND a.amount_minor=h.share_minor) followed USING (line,movement,minor)
    WHERE settled.line IS NULL OR followed.line IS NULL)
$$;

-- 0348's exact void; the items are locked for tax as for a price.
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
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,issue.claim_id) AND s.price_variance_minor::numeric+s.tax_variance_minor<>0));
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

-- How much of an arrival one standing bill still holds: what it billed less what went back of it.
CREATE FUNCTION north_star_internal.stock_bill_left(c uuid,receipt uuid,claim uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (SELECT coalesce(sum(s.quantity),0) FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id,s.claim_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt,claim) AND s.reversal_of IS NULL)
    -(SELECT coalesce(sum(d.quantity-coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id,u.kind)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id,'takeBack')),0)),0)
      FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id,d.bill_claim_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt,claim))
$$;

-- Whether any bill that stands on this arrival has sales tax.
CREATE FUNCTION north_star_internal.stock_bills_taxed(c uuid,receipt uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.bill_clearing_claims h USING (tenant_id,environment_id,company_id,claim_id)
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=(h.tenant_id,h.environment_id,
        north_star_internal.tax_live_assessment(h.company_id,h.entity_id,h.record_id))
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt)
      AND h.reason_code='openItem.issue' AND s.reversal_of IS NULL AND a.tax_total<>0)
$$;

-- 0348's position of an arrival: goods go back at what their bill says they cost, its tax
-- that is not claimed back included. Of an arrival on several bills they stand on the one
-- that has most of it left where one of them has sales tax, so that the credit gives back
-- the tax of a bill that bore it; without tax on the first, as before.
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
  ), live AS (SELECT h.reason_code,s.claim_id,s.quantity,s.clearing_minor,s.price_variance_minor+s.tax_variance_minor AS added_minor FROM platform.bill_clearing_settlements s
      JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,receipt) AND s.reversal_of IS NULL
      AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
        WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,c,s.settlement_id))
  -- Billed in part: what is not billed yet goes back first, at its own cost.
  ), standing AS (SELECT (SELECT o.claim_id FROM live o WHERE o.reason_code='openItem.issue' GROUP BY o.claim_id
        ORDER BY CASE WHEN north_star_internal.stock_bills_taxed(c,receipt) THEN north_star_internal.stock_bill_left(c,receipt,o.claim_id) END DESC,o.claim_id::text LIMIT 1) AS claim,sum(quantity) AS units,sum(clearing_minor+added_minor) AS minor,sum(clearing_minor) AS cleared FROM live WHERE reason_code='openItem.issue'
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

-- One return line stands on one bill. Where any bill of the arrival has sales tax, a line may
-- not take more than its own bill has left: the credit could not give back the other's tax.
CREATE FUNCTION north_star_internal.stock_return_one_bill() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE held numeric:=north_star_internal.stock_bill_left(NEW.company_id,NEW.receipt_movement_id,NEW.bill_claim_id); BEGIN
  IF NEW.quantity>held AND north_star_internal.stock_bills_taxed(NEW.company_id,NEW.receipt_movement_id) THEN
    RAISE EXCEPTION 'supplierCredit.returnTwoBills: %',trim_scale(held); END IF;
  RETURN NEW; END $$;
CREATE TRIGGER return_one_bill BEFORE INSERT ON platform.stock_return_credits_due
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_return_one_bill();

-- What is taken from stock is rounded at its average, what goes back at its bill's share: when
-- the last of an item goes back, the two can differ by cents that would stay on no goods. The
-- return then takes what stock holds, and its credit puts the difference on Price difference.
-- Only rounding: at most one cent for each movement of the item since the arrival (a transfer
-- moves no cost and counts for nothing), and only on a billed line, whose credit is still to
-- come: of several, the one that arrived first; and never more than 5 cents in one return,
-- however often its items moved. Anything more is refused as before.
-- `lastOfItem` in document-stock-back-cost.ts is the same rule. It counts what was there before
-- this return and nothing later, so the check of the books asks it again, long afterwards.
CREATE FUNCTION north_star_internal.stock_return_last(c uuid,tx uuid,cur text,plan jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e
  ), own AS (SELECT m.movement_id,m.item_id,m.source_line_id,m.quantity_delta,(plan#>>ARRAY[m.movement_id::text,'minor'])::numeric AS minor,
      (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean AS billed,
      date_trunc('milliseconds',o.effective_at) AS effective,date_trunc('milliseconds',o.recorded_at) AS recorded,m.effective_at AS at,m.recorded_at AS written
    FROM scope JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
  ), bears AS (SELECT DISTINCT ON (item_id) * FROM own WHERE billed ORDER BY item_id,effective,recorded,source_line_id
  ), left_over AS (SELECT b.movement_id,b.minor,held.moves,held.units+gone.units AS units,held.minor+gone.minor AS cents
    FROM bears b CROSS JOIN scope CROSS JOIN LATERAL (SELECT sum(quantity_delta) AS units,sum(minor) AS minor FROM own WHERE own.item_id=b.item_id) gone
    CROSS JOIN LATERAL (SELECT sum(m.quantity_delta) AS units,
        count(*) FILTER (WHERE m.effect NOT IN ('transferIn','transferOut')
          AND (date_trunc('milliseconds',m.effective_at),date_trunc('milliseconds',m.recorded_at))>(b.effective,b.recorded)) AS moves,
        coalesce(sum(k.minor_delta),0)+coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
          JOIN platform.stock_cost_additions v USING (tenant_id,environment_id,company_id,addition_id)
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id,v.currency_code)=(t,e,c,b.item_id,cur) AND (s.effective_at,s.recorded_at)<=(b.at,b.written)
            -- Written in the same moment: the numbers of the two entries say which came first.
            AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes y JOIN platform.ledger_entries mine USING (tenant_id,environment_id,company_id,entry_id)
              JOIN platform.ledger_entries its ON (its.tenant_id,its.environment_id,its.company_id,its.entry_id)=(t,e,c,v.entry_id)
              WHERE (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=(t,e,c,tx) AND its.entry_number>mine.entry_number)),0) AS minor
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,cur)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,b.item_id)
        AND (m.effective_at,m.recorded_at,m.transaction_id)<(b.at,b.written,tx)) held
  ), takes AS (SELECT * FROM left_over WHERE units=0 AND cents<>0 AND abs(cents)<=moves AND minor<=cents)
  SELECT plan||coalesce((SELECT jsonb_object_agg(movement_id,(plan->movement_id::text)||jsonb_build_object('minor',minor-cents))
    FROM takes HAVING sum(abs(cents))<=5),'{}')
$$;

-- What each line of a stored return had to give by its bill or its arrival, before any rounding
-- of the last goods: worked out again from the bills, the voids and the returns that were there
-- before it, never read from the return. The numbers of the entries say which came first; a
-- return worth nothing has none, and then the moments do.
CREATE FUNCTION north_star_internal.stock_return_shares(c uuid,tx uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e
  ), own AS (SELECT m.movement_id,m.reversal_of_movement_id AS receipt,-m.quantity_delta AS units,m.effective_at,m.recorded_at,n.entry_number
    FROM scope JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
    LEFT JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,tx)
    LEFT JOIN platform.ledger_entries n ON (n.tenant_id,n.environment_id,n.company_id,n.entry_id)=(t,e,c,o.entry_id)
  ), gone AS (SELECT w.movement_id,coalesce(sum(s.quantity) FILTER (WHERE s.kind='open'),0) AS open_units,
      coalesce(sum(s.clearing_minor) FILTER (WHERE s.kind='open'),0) AS open_minor,
      coalesce(sum(s.quantity) FILTER (WHERE s.kind<>'open'),0) AS due_units,coalesce(sum(s.clearing_minor) FILTER (WHERE s.kind<>'open'),0) AS due_minor
    FROM scope CROSS JOIN north_star_internal.stock_sent_back(c) s
    -- Goods taken in again name the return they come from, and that one names the arrival.
    LEFT JOIN platform.stock_return_credits_due d ON s.kind='takeBack' AND (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,s.receipt_movement)
    JOIN own w ON w.receipt=coalesce(d.receipt_movement_id,s.receipt_movement)
    JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,s.movement_id)
      AND (m.effective_at,m.recorded_at,m.transaction_id)<(w.effective_at,w.recorded_at,tx) GROUP BY w.movement_id
  ), bills AS (SELECT w.movement_id,sum(s.quantity) AS units,sum(s.clearing_minor) AS cleared,sum(s.line_cost_minor) AS minor
    FROM scope CROSS JOIN own w JOIN platform.bill_clearing_settlements s ON (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,w.receipt)
    JOIN platform.bill_clearing_claims h USING (tenant_id,environment_id,company_id,claim_id)
    JOIN platform.open_item_post_dispositions p USING (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id)
    JOIN platform.ledger_entries n USING (tenant_id,environment_id,company_id,entry_id)
    WHERE h.reason_code IN ('openItem.issue','openItem.void')
      AND CASE WHEN w.entry_number IS NULL THEN n.recorded_at<=w.recorded_at ELSE n.entry_number<w.entry_number END GROUP BY w.movement_id
  ), found AS (SELECT w.movement_id,w.units AS now,r.quantity_delta AS came,coalesce(k.minor_delta,0) AS worth,
      (k.unit_cost->>'n')::numeric*power(10::numeric,k.minor_scale) AS n,(k.unit_cost->>'d')::numeric AS d,
      coalesce(b.units,0) AS units,coalesce(b.cleared,0) AS cleared,coalesce(b.minor,0) AS minor,
      coalesce(g.open_units,0) AS open_units,coalesce(g.open_minor,0) AS open_minor,coalesce(g.due_units,0) AS due_units,coalesce(g.due_minor,0) AS due_minor
    FROM scope CROSS JOIN own w JOIN platform.inventory_movement_facts r ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,w.receipt)
    LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,w.receipt)
    LEFT JOIN bills b ON b.movement_id=w.movement_id LEFT JOIN gone g ON g.movement_id=w.movement_id)
  -- As `stock_receipt_position` has it: what is not billed goes back first, at its own cost.
  SELECT jsonb_object_agg(movement_id,jsonb_build_object('billed',units>0 AND units+open_units>=came,'minor',
      -CASE WHEN units>0 AND units+open_units>=came THEN north_star_internal.stock_live_part(units,minor,due_units,due_minor,now)
        ELSE north_star_internal.stock_unbilled_part(came-units-open_units,worth-cleared-open_minor,n,d,now) END)) FROM found
$$;

-- Whether the cents that a line gone whole gave more or less than it is worth (`off`) are the
-- rounding of the last goods, exactly: asked of the last return of that line.
CREATE FUNCTION north_star_internal.stock_return_rounded(c uuid,receipt uuid,off numeric) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e
  ), last AS (SELECT m.transaction_id AS tx,m.movement_id AS line,m.item_id,k.currency,k.minor_delta AS gave
    FROM scope CROSS JOIN north_star_internal.stock_sent_back(c) s
    JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,s.movement_id)
    JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,s.movement_id)
    WHERE s.receipt_movement=receipt AND s.kind IN ('due','open') ORDER BY m.effective_at DESC,m.recorded_at DESC,m.transaction_id DESC LIMIT 1
  ), told AS (SELECT last.*,due.shares,north_star_internal.stock_return_last(c,tx,currency,due.shares) AS plan
    FROM last CROSS JOIN LATERAL (SELECT north_star_internal.stock_return_shares(c,tx) AS shares) due
  ), line_told AS (SELECT told.*,(shares#>>ARRAY[line::text,'minor'])::numeric AS share,(plan#>>ARRAY[line::text,'minor'])::numeric AS takes FROM told)
  SELECT EXISTS (SELECT FROM scope CROSS JOIN line_told WHERE takes<>share AND gave-share=off
    -- What the rule says leaves the item at 0 units and at exactly 0.00.
    AND gave=takes
    -- One line of the item took it: every other gave its own share.
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.item_id,k.currency)=(t,e,c,tx,line_told.item_id,line_told.currency)
        AND m.movement_id<>line AND k.minor_delta IS DISTINCT FROM (plan#>>ARRAY[m.movement_id::text,'minor'])::numeric))
$$;

-- 0261 whole, but for the return that takes the last of an item.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_send_back(r uuid,c uuid,tx uuid,g uuid,instant timestamptz,revision bigint,billed_seen uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; books platform.ledger_companies; enrolled boolean; taking boolean; cur text; receipts uuid[];
  plan jsonb; legs jsonb; prov jsonb; total bigint; ids uuid[]; entry uuid; digest text; claim uuid; carries boolean; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  enrolled:=FOUND;
  -- An older snapshot would sum without the return or bill it waited for.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  -- Each line undoes one stored movement, once, unchanged but for its quantity
  -- and by another action: a received one goes back, a sent-back one comes in.
  SELECT bool_and(m.quantity_delta>0) INTO taking FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF taking IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (o.effect IS DISTINCT FROM m.effect
        OR m.effect NOT IN ('receipt','receive') OR (o.reversal_of_movement_id IS NOT NULL) IS DISTINCT FROM taking
        OR o.disposition<>'complete' OR (m.quantity_delta>0) IS DISTINCT FROM taking OR (o.quantity_delta<0) IS DISTINCT FROM taking
        OR o.operation_id=m.operation_id OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id)))
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      GROUP BY m.reversal_of_movement_id HAVING count(*)>1)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  -- What came in: a return's own receipt when goods are taken in again.
  SELECT array_agg(coalesce(o.reversal_of_movement_id,o.movement_id)),min(k.currency) INTO receipts,cur FROM platform.inventory_movement_facts m
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,o.movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF enrolled THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts o JOIN platform.stock_accounting_outcomes y USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts) AND y.disposition='held' AND NOT EXISTS (
        SELECT FROM platform.stock_accounting_releases x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,o.transaction_id)))
      THEN RAISE EXCEPTION 'stockAccounting.returnHeld'; END IF;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts o LEFT JOIN platform.stock_accounting_outcomes y USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts) AND y.transaction_id IS NULL)
      THEN RAISE EXCEPTION 'stockAccounting.returnBeforeBooks'; END IF;
    -- A line received free opened no clearing row; its quantity is bounded below.
    IF EXISTS (SELECT FROM platform.stock_clearing_entitlements q WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts)) THEN
      PERFORM FROM north_star_internal.bill_lock_receipts(c,cur,ARRAY(SELECT q.movement_id FROM platform.stock_clearing_entitlements q
        WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts))); END IF; END IF;
  PERFORM FROM platform.inventory_movement_facts o WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts)
    ORDER BY o.movement_id FOR NO KEY UPDATE;

  -- Every figure from here on is read after those locks.
  IF taking THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND NOT EXISTS (SELECT FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,m.reversal_of_movement_id)))
      THEN RAISE EXCEPTION 'stockAccounting.takeBackUnbilled'; END IF;
    SELECT jsonb_object_agg(m.movement_id,jsonb_build_object('minor',north_star_internal.stock_live_part(d.quantity,d.amount_minor,
        coalesce(u.units,0),coalesce(u.minor,0),m.quantity_delta))) INTO plan
      FROM platform.inventory_movement_facts m JOIN platform.stock_return_credits_due d
        ON (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,m.reversal_of_movement_id)
      LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,d.movement_id)) u ON true
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE v->>'minor' IS NULL) THEN RAISE EXCEPTION 'stockAccounting.takeBackExceeds'; END IF;
  ELSE
    SELECT jsonb_object_agg(m.movement_id,jsonb_build_object('billed',p.booked AND p.billed,'bill',p.bill_claim,'minor',
        -CASE WHEN p.billed THEN north_star_internal.stock_live_part(p.units,p.minor,p.gone_units,p.gone_minor,-m.quantity_delta)
          ELSE north_star_internal.stock_unbilled_part(p.units-p.gone_units,p.minor-p.gone_minor,p.unit_minor_n,p.unit_minor_d,-m.quantity_delta) END)) INTO plan
      FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_receipt_position(t,e,c,m.reversal_of_movement_id,tx) p
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF billed_seen IS NULL AND EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE (v->>'billed')::boolean) THEN RAISE EXCEPTION 'stockAccounting.returnBilled'; END IF;
    -- A bill was issued or voided since the person looked: other words and other
    -- cents were confirmed.
    IF billed_seen IS NOT NULL AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean IS DISTINCT FROM (m.reversal_of_movement_id=ANY(billed_seen)))
      THEN RAISE EXCEPTION 'stockAccounting.returnReview'; END IF;
    IF EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE v->>'minor' IS NULL) THEN RAISE EXCEPTION 'stockAccounting.returnExceeds'; END IF; END IF;

  IF NOT taking THEN plan:=north_star_internal.stock_return_last(c,tx,cur,plan); END IF;

  -- The exact share of the original line, with those cents.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) THEN
    IF EXISTS (WITH due AS (SELECT * FROM north_star_internal.stock_back_components(t,e,c,tx,plan))
      SELECT FROM due FULL JOIN (SELECT k.* FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
            USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) k USING (movement_id,currency)
        WHERE (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta) IS DISTINCT FROM
          (due.minor_scale,due.minor_delta,due.covered_quantity_delta,due.unit_cost,due.value_delta))
      THEN RAISE EXCEPTION 'stockAccounting.returnReview'; END IF;
  ELSE
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
        minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,x.movement_id,x.currency,x.minor_scale,x.minor_delta,x.covered_quantity_delta,x.unit_cost,x.value_delta
        FROM north_star_internal.stock_back_components(t,e,c,tx,plan) x; END IF;
  -- The goods still here are worth nothing only when there are none, and never
  -- less than nothing: part of a receipt may have been used at an average.
  IF NOT taking THEN
    SELECT bool_or(z.added<>0) INTO carries FROM (SELECT sum(m.quantity_delta) AS units,sum(k.minor_delta) AS minor,
        coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions v USING (tenant_id,environment_id,company_id,addition_id)
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id,v.currency_code)=(t,e,c,m.item_id,cur)),0) AS added
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND k.currency=cur
        AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
      GROUP BY m.item_id) z WHERE z.units<0 OR z.minor+z.added<0 OR (z.units=0 AND z.minor+z.added<>0);
    IF carries THEN RAISE EXCEPTION 'stockCost.returnLeavesCost'; END IF;
    IF carries IS NOT NULL THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  -- Without stock in the books the goods move at their cost and nothing waits.
  IF NOT enrolled THEN RETURN; END IF;

  SELECT sum(k.minor_delta),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through
    THEN RAISE EXCEPTION 'stockAccounting.returnClosed'; END IF;
  -- An owner-built document's own confirmation stands behind its movement (0165).
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    SELECT t,e,c,tx,d.grant_id,CASE WHEN d.grant_id IS NOT NULL THEN pg_current_xact_id() END FROM (SELECT) one
      LEFT JOIN platform.inventory_document_grants d ON (d.tenant_id,d.environment_id,d.company_id,d.transaction_id,d.grant_id)=(t,e,c,tx,g);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN taking THEN 'stock.supplierTakeBack' ELSE 'stock.supplierReturn' END);
  IF total<>0 THEN
    -- One pair per line, on the accounts its receipt was booked on.
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,n) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,coalesce(o.reversal_of_movement_id,o.movement_id))
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,q.clearing_account_id)
      CROSS JOIN LATERAL (VALUES (1,jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN taking THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (2,jsonb_build_object('accountId',q.clearing_account_id,'roleId',a.kind_role_id,'side',CASE WHEN taking THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint))) v(n,leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
    IF legs IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(legs) l JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,(l->>'accountId')::uuid) WHERE NOT a.active)
      THEN RAISE EXCEPTION 'stockAccounting.returnAccount'; END IF;
    digest:=north_star_internal.ledger_entry_digest(c,'posting',cur,north_star_internal.ledger_business_day(c,instant),legs,prov);
    INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
      VALUES(t,e,c,tx,r,NULL,digest);
    entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',
      to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,legs,prov,NULL); END IF;
  digest:=coalesce(digest,encode(sha256(convert_to(prov::text,'UTF8')),'hex'));
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN total=0 THEN 'zeroValue' ELSE 'posted' END,cur,total,entry,ids);

  IF taking THEN
    INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
      SELECT DISTINCT t,e,c,m.source_entity_id,m.source_record_id,'stock.takeBack',g,r,digest
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      RETURNING claim_id INTO STRICT claim;
    INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
        quantity,clearing_minor,credited_minor,difference_minor)
      SELECT t,e,c,claim,m.reversal_of_movement_id,m.source_line_id,'takeBack',cur,m.quantity_delta,k.minor_delta,0,0
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) ORDER BY m.source_line_id;
    RETURN; END IF;
  -- Goods received free have nothing to bill and nothing to credit.
  IF NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements q WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts))
    THEN RETURN; END IF;
  INSERT INTO platform.bill_clearing_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
    SELECT DISTINCT t,e,c,m.source_entity_id,m.source_record_id,'stock.return',g,r,digest
      FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
    RETURNING claim_id INTO STRICT claim;
  INSERT INTO platform.bill_clearing_settlements(tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
      quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
    SELECT t,e,c,claim,q.movement_id,m.source_line_id,cur,-m.quantity_delta,-k.minor_delta,-k.minor_delta,0,0
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND NOT (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean
      ORDER BY m.source_line_id;
  INSERT INTO platform.stock_return_credits_due(tenant_id,environment_id,company_id,movement_id,transaction_id,claim_id,
      receipt_movement_id,bill_claim_id,source_line_entity_id,source_line_id,clearing_account_id,currency_code,quantity,amount_minor)
    SELECT t,e,c,m.movement_id,tx,claim,q.movement_id,(plan#>>ARRAY[m.movement_id::text,'bill'])::uuid,m.source_line_entity_id,m.source_line_id,
        q.clearing_account_id,cur,-m.quantity_delta,-k.minor_delta
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean
      ORDER BY m.source_line_id; END $$;

-- 0348's plan of finished goods: a bill that names the record holds there its tax that is
-- not claimed back, and claimed tax stands elsewhere. Nothing about tax is left to ask.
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

-- 0330's plan of a later cost: the bill's line holds its tax that is not claimed back.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_plan(released uuid,c uuid,entity text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  coarse constant numeric:=100000000000000000000; whole constant numeric:=10000000000000000000000000000000000000000;
  b platform.stock_accounting_companies; books platform.ledger_companies; src record; wanted uuid[]; typed jsonb:='{}'; pair text;
  split text:=args->>'split'; amount bigint; scale smallint; day date; r record; lines jsonb:='[]'; weights numeric[]:='{}'; shares numeric[];
  trace jsonb; stocked bigint; stocked_total bigint:=0; exact numeric; n integer:=0; units text[]; charged integer; cost uuid;
  named jsonb; gone jsonb; jobs jsonb:='[]'; parts numeric[]; legs jsonb:='[]'; traces jsonb:='{}'; stands text; plan jsonb; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noStockBooks'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  SELECT count(*) INTO charged FROM north_star_internal.stock_cost_sources(c,entity,record);
  IF charged=0 THEN RAISE EXCEPTION 'stockCost.nothingCharged'; END IF;
  IF charged>1 AND args->>'charge' IS NULL THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT * INTO src FROM north_star_internal.stock_cost_sources(c,entity,record) s WHERE args->>'charge' IS NULL OR s.line_number::text=args->>'charge';
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=src.currency;
  amount:=north_star_internal.stock_cost_minor(args->>'amount',scale);
  IF amount=0 THEN RAISE EXCEPTION 'stockCost.amountInvalid: %',args->>'amount'; END IF;
  IF amount>src.amount-src.used THEN RAISE EXCEPTION 'stockCost.moreThanLeft: %',src.amount-src.used; END IF;
  IF split IS NULL OR split NOT IN ('value','quantity','typed') THEN RAISE EXCEPTION 'stockCost.splitNeeded'; END IF;
  -- `receipts`: received lines, comma-separated; with a typed split each is `line=amount`.
  FOREACH pair IN ARRAY string_to_array(coalesce(args->>'receipts',''),',') LOOP
    pair:=btrim(pair);
    IF pair !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(=[0-9.]+)?$' OR (split='typed')<>(position('=' IN pair)>0) THEN
      RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
    IF typed ? split_part(pair,'=',1) THEN RAISE EXCEPTION 'stockCost.receiptRepeated'; END IF;
    typed:=typed||jsonb_build_object(split_part(pair,'=',1),split_part(pair,'=',2)); END LOOP;
  SELECT array_agg(k::uuid) INTO wanted FROM jsonb_object_keys(typed) k;
  IF wanted IS NULL THEN RAISE EXCEPTION 'stockCost.receiptNeeded'; END IF;
  IF cardinality(wanted)>200 THEN RAISE EXCEPTION 'stockCost.tooMany'; END IF;
  day:=src.day;
  FOR r IN SELECT * FROM north_star_internal.stock_cost_receipts(c,released) x WHERE x.movement_id=ANY(wanted)
      ORDER BY x.effective_at,x.transaction_id,x.source_line_id,x.movement_id LOOP
    IF r.currency<>src.currency THEN RAISE EXCEPTION 'stockCost.otherCurrency: %',r.currency; END IF;
    n:=n+1; day:=greatest(day,coalesce(r.entry_day,r.day)); units:=units||r.unit;
    weights:=weights||CASE split WHEN 'value' THEN r.minor WHEN 'quantity' THEN trunc(r.quantity*1000000000000000000)
      ELSE north_star_internal.stock_cost_minor(typed->>r.movement_id::text,scale)::numeric END;
    lines:=lines||jsonb_build_object('movement',r.movement_id,'item',r.item_id,'unit',r.unit,'quantity',trim_scale(r.quantity)::text,
      'day',r.day,'entry',r.entry_number,'cost',r.minor::text); END LOOP;
  IF n<>cardinality(wanted) THEN RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
  IF split='quantity' AND (SELECT count(DISTINCT u) FROM unnest(units) u)>1 THEN RAISE EXCEPTION 'stockCost.unitsDiffer'; END IF;
  IF split='typed' THEN
    IF (SELECT sum(w) FROM unnest(weights) w)<>amount THEN
      RAISE EXCEPTION 'stockCost.typedTotal: %',(SELECT sum(w) FROM unnest(weights) w); END IF;
    shares:=weights;
  ELSE
    IF (SELECT sum(w) FROM unnest(weights) w)=0 THEN RAISE EXCEPTION 'stockCost.noValue'; END IF;
    shares:=north_star_internal.stock_cost_allocate(amount,weights); END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT north_star_internal.stock_cost_items(c,(l->>'item')::uuid) FROM jsonb_array_elements(lines) l)) THEN
    RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  FOR i IN 1..n LOOP
    stocked:=0; stands:=lines#>>ARRAY[(i-1)::text,'item'];
    IF shares[i]>0 THEN
      trace:=north_star_internal.stock_cost_trace(c,(lines#>>ARRAY[(i-1)::text,'movement'])::uuid,(lines#>>ARRAY[(i-1)::text,'item'])::uuid,shares[i]);
      -- Half up on the exact share, after dropping the last digits of its 60.
      exact:=div((trace->>'stays')::numeric+coarse/2,coarse);
      stocked:=div(2*exact+whole,2*whole); stands:=trace->>'stands';
      SELECT traces||coalesce(jsonb_object_agg(g->>'movement',((g->>'part')::numeric+coalesce((traces->>(g->>'movement'))::numeric,0))::text),'{}')
        INTO traces FROM jsonb_array_elements(trace->'gone') g; END IF;
    stocked_total:=stocked_total+stocked;
    lines:=jsonb_set(lines,ARRAY[(i-1)::text],(lines->(i-1))||jsonb_build_object('share',shares[i]::text,'stocked',stocked::text,'stands',stands)); END LOOP;
  -- What is gone, on the record each take named when its action counts costs there (0202).
  IF amount>stocked_total THEN
    SELECT cost_account INTO cost FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noCostOfSales'; END IF;
    SELECT jsonb_agg(jsonb_build_object('entity',g.entity,'record',g.record,'part',g.part::text)||
          CASE WHEN g.marks IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',g.marks) END
          ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST),
        array_agg(g.part ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST) INTO jobs,parts FROM (
      SELECT CASE WHEN tagged THEN m.cost_object_entity_id END AS entity,CASE WHEN tagged THEN m.cost_object_record_id END AS record,
          north_star_internal.stock_mark(c,m.movement_id) AS marks,sum(z.carried::numeric) AS part
        FROM jsonb_each_text(traces) z(taken,carried) JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,z.taken::uuid)
        CROSS JOIN LATERAL (SELECT m.effect='issue' AND m.cost_object_record_id IS NOT NULL AND EXISTS (
          SELECT FROM platform.inventory_document_grants g
            CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
            WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,m.transaction_id)
              AND v->>'operationId'=g.operation_id AND v#>'{block,costObjectLink}' IS NOT NULL) AS tagged) named
        GROUP BY 1,2,3) g;
    IF jobs IS NULL THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
    parts:=north_star_internal.stock_cost_allocate(amount-stocked_total,parts);
    SELECT jsonb_agg((j-'part')||jsonb_build_object('amount',parts[i]::text) ORDER BY i) INTO jobs FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i); END IF;
  IF stocked_total>0 THEN legs:=legs||jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
    'side','D','amount',stocked_total); END IF;
  SELECT legs||coalesce(jsonb_agg(jsonb_build_object('accountId',cost,'roleId','northstar.ledger:role.cost_of_sales','side','D',
      'amount',(j->>'amount')::bigint)||CASE WHEN j->>'record' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('costObject',
        jsonb_build_object('dimensionId','costObject','entityId',j->>'entity','recordId',j->>'record')) END||
      CASE WHEN j ? 'dimensions' THEN jsonb_build_object('dimensions',j->'dimensions') ELSE '{}'::jsonb END ORDER BY i),'[]') INTO legs
    FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i) WHERE j->>'amount'<>'0';
  legs:=legs||(jsonb_build_object('accountId',src.account_id,'roleId',src.role_id,'side','C','amount',amount)||
    CASE WHEN src.members IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(src.members) END);
  -- In the period of the bill, or of the goods when they came later. Never into a closed month.
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN
    RAISE EXCEPTION 'stockCost.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('company',c,'entity',entity,'record',record,'entry',src.entry_id,'line',src.line_number,'account',src.code,
    'accountLabel',src.label,'currency',src.currency,'scale',scale,'amount',amount::text,'charged',src.amount::text,'used',src.used::text,
    'split',split,'date',day,'lines',lines,'stocked',stocked_total::text,'gone',jobs,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0348's proof of a mark that was copied. The claim of this very entry also names the
-- records that nothing but tax goes to; another price keeps asking for the record.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_copied(company uuid,kind text,provenance jsonb,member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.ledger_mark_copied_before_bill_price(company,kind,provenance,member)
    OR (kind='posting' AND provenance->>'reasonCode'='openItem.issue' AND member->>'dimensionId'='costObject' AND EXISTS (
      SELECT FROM platform.bill_clearing_claims q WHERE (q.tenant_id,q.environment_id,q.company_id,q.entity_id,q.record_id,q.reason_code,q.claimed_xact)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,provenance->>'sourceTypeId',(provenance->>'recordId')::uuid,
            'openItem.issue',pg_current_xact_id())
        AND q.taken_from @> jsonb_build_array(jsonb_build_object('entity',member->'entityId','record',member->'recordId'))))
    OR (kind='posting' AND provenance->>'reasonCode'='openItem.issue' AND member->>'dimensionId'<>'costObject' AND EXISTS (
      SELECT FROM platform.bill_clearing_claims q CROSS JOIN LATERAL jsonb_path_query(q.taken_from,'$[*] ? (@.type()=="string")') i
        CROSS JOIN LATERAL north_star_internal.stock_cost_items(company,(i#>>'{}')::uuid) kept(item)
        JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(q.tenant_id,q.environment_id,q.company_id,kept.item)
        WHERE (q.tenant_id,q.environment_id,q.company_id,q.entity_id,q.record_id,q.reason_code,q.claimed_xact)=(north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(),company,provenance->>'sourceTypeId',(provenance->>'recordId')::uuid,'openItem.issue',pg_current_xact_id())
          AND north_star_internal.stock_mark(company,m.movement_id) @> jsonb_build_array(member)))
$$;

-- 0317's reckoning of a credit; a supplier's credit gives back both parts of the tax, what
-- the bill claimed and what it did not.
CREATE OR REPLACE FUNCTION north_star_internal.tax_compute_credit(company uuid, credited_entity text, credited uuid, own uuid,
  currency text, document_date date, doc_scale integer, lines jsonb, own_direction text DEFAULT 'output')
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice platform.document_tax_assessments; line_rows jsonb := '[]'; parts jsonb := '[]'; totals jsonb := '[]';
  sub numeric; tax_sum numeric; over text; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND credited IS NOT NULL AND own IS NOT NULL
      AND own_direction IN ('output', 'input') AND currency ~ '^[A-Z]{3}$' AND doc_scale BETWEEN 0 AND 6 AND document_date IS NOT NULL AND isfinite(document_date)
      AND jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 500) IS NOT TRUE
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE (l->>'base' ~ '^[0-9]{1,30}(\.[0-9]{1,18})?$' AND l->>'creditedLine' IS NOT NULL) IS NOT TRUE) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE (l->>'base')::numeric <> round((l->>'base')::numeric, doc_scale)) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  SELECT sum((l->>'base')::numeric) INTO sub FROM jsonb_array_elements(lines) l;
  SELECT a.* INTO invoice FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, credited_entity, credited));
  IF invoice.assessment_id IS NOT NULL THEN
    IF (invoice.currency_code, invoice.scale, invoice.direction, invoice.effect) IS DISTINCT FROM (currency, doc_scale, own_direction, 'charge'::text)
       OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE NOT EXISTS (SELECT FROM platform.document_tax_lines d
          WHERE (d.tenant_id, d.environment_id, d.assessment_id, d.line_id) = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid))) THEN
      RAISE EXCEPTION 'tax.creditedDocumentUnavailable'; END IF;
    SELECT jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'creditedLine', d.line_id, 'codeId', d.code_id, 'code', c.code,
        'version', d.code_version, 'base', l->>'base') ORDER BY l->>'lineId') INTO line_rows
      FROM jsonb_array_elements(lines) l
      JOIN platform.document_tax_lines d ON (d.tenant_id, d.environment_id, d.assessment_id, d.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid)
      JOIN platform.tax_catalog_codes c ON (c.tenant_id, c.environment_id, c.code_id) = (t, e, d.code_id);
    SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'componentId', p.component_id,
        'rate', p.rate_percent::text, 'recoverable', p.recoverable_percent::text, 'base', l->>'base',
        'scope', p.exemption_scope, 'reason', p.exemption_reason,
        'nonRecoverable', CASE own_direction WHEN 'input' THEN round(0::numeric, doc_scale)::text END,
        'unrounded', (CASE WHEN p.exemption_scope IS NULL THEN (l->>'base')::numeric * p.rate_percent * 0.01 ELSE 0 END)::text)
        ORDER BY l->>'lineId', p.component_id), '[]') INTO parts
      FROM jsonb_array_elements(line_rows) l
      JOIN platform.document_tax_line_components p ON (p.tenant_id, p.environment_id, p.assessment_id, p.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid);
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', k.jurisdiction_id,
        'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
        'tax', given.tax::text, 'recoverable', (CASE own_direction WHEN 'input' THEN claimed.tax ELSE round(0::numeric, doc_scale) END)::text,
        'registrationId', k.registration_id,
        'left', (k.tax - before.tax)::text) || CASE own_direction WHEN 'output' THEN '{}'::jsonb ELSE jsonb_build_object(
          'overBill', before.unrounded + g.unrounded > k.unrounded) END ORDER BY g.component_id), '[]') INTO totals
      FROM (SELECT d->>'componentId' AS component_id,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
          sum((d->>'unrounded')::numeric) AS unrounded,
          sum((d->>'unrounded')::numeric * (100 - (d->>'recoverable')::numeric) * 0.01) AS unclaimed
        FROM jsonb_array_elements(parts) d GROUP BY 1) g
      JOIN platform.document_tax_component_totals k ON (k.tenant_id, k.environment_id, k.assessment_id, k.component_id)
        = (t, e, invoice.assessment_id, g.component_id)
      -- What the credits that stand gave back of this tax: before the rounding, and in cents.
      CROSS JOIN LATERAL (SELECT coalesce(sum(b.unrounded), 0) AS unrounded, coalesce(sum(b.tax), 0) AS tax, coalesce(sum(b.recoverable), 0) AS recoverable
        FROM platform.document_tax_component_totals b JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
        WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, b.component_id) = (t, e, invoice.assessment_id, g.component_id)
          AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
            WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))) before
      -- A supplier's credit that takes back the last of what was taxed takes
      -- exactly the rest, so a figure the bill printed goes back to the cent.
      CROSS JOIN LATERAL (SELECT CASE
          WHEN own_direction = 'input' AND before.unrounded + g.unrounded >= k.unrounded THEN k.tax - before.tax
          WHEN own_direction = 'input' AND round(before.unrounded + g.unrounded, doc_scale) > k.tax THEN k.tax - before.tax
          ELSE greatest(round(before.unrounded + g.unrounded, doc_scale) - before.tax, round(0::numeric, doc_scale)) END AS tax) given
      -- Of that, what the bill did not claim: each line's own part, rounded on all given back
      -- so far, and never more of either part than the bill has left; so all of it where the
      -- bill claimed nothing, for want of a number.
      CROSS JOIN LATERAL (SELECT g.unclaimed + coalesce((SELECT sum(p.unrounded * (100 - p.recoverable_percent) * 0.01)
          FROM platform.document_tax_line_components p JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
          WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, p.component_id) = (t, e, invoice.assessment_id, g.component_id)
            AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
              WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))), 0) AS exact) sofar
      CROSS JOIN LATERAL (SELECT given.tax - greatest(0, given.tax - (k.recoverable - before.recoverable), least(given.tax,
          k.tax - k.recoverable - (before.tax - before.recoverable),
          round(sofar.exact, doc_scale) - (before.tax - before.recoverable))) AS tax) claimed;
    -- And over the lines, to the cent, by 0317's own split. A cent can be left unclaimed though
    -- every line of this credit is claimed in full, where the bill's rounding left it: then no
    -- line weighs anything, and it is shared by the tax alone, as 0317 does without a number.
    IF own_direction = 'input' THEN
      parts := north_star_internal.tax_allocate_printed(jsonb_build_object('scale', doc_scale, 'direction', 'input', 'printed', '[]'::jsonb, 'parts', parts,
        'components', (SELECT coalesce(jsonb_agg(c || '{"computed":"-1"}' || CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(parts) p
              WHERE p->>'componentId' = c->>'componentId' AND (p->>'unrounded')::numeric * (100 - (p->>'recoverable')::numeric) > 0)
            THEN '{}'::jsonb ELSE '{"registrationId":null}' END), '[]') FROM jsonb_array_elements(totals) c)))->'parts'; END IF;
    SELECT 'taxOverBill: ' || n.label INTO over FROM jsonb_array_elements(totals) c
      JOIN platform.tax_components n ON (n.tenant_id, n.environment_id, n.component_id) = (t, e, c->>'componentId')
      WHERE (c->>'overBill')::boolean ORDER BY n.label LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'supplierCredit.%', over; END IF; END IF;
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c;
  RETURN jsonb_build_object('companyId', company, 'direction', own_direction, 'effect', 'credit', 'currency', currency,
    'taxPoint', coalesce(invoice.tax_point, document_date)::text,
    'taxPointSource', CASE WHEN invoice.assessment_id IS NULL THEN 'documentDate' ELSE 'creditedDocument' END,
    'creditedAssessment', invoice.assessment_id, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- 0330's plan of a credit for goods sent back: what the supplier credits for a line is its
-- amount and its tax that was not claimed back, as the goods left with it.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_credit_plan(binding jsonb,company uuid,item_id uuid,facts jsonb,components jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  goods jsonb:=facts->'returnedGoods'; plan jsonb; control jsonb; clearing jsonb; lines jsonb; over jsonb; total bigint; difference bigint; minor smallint; taxes jsonb; booked jsonb := '[]'; tax_leg jsonb; kept uuid[]; retired text; apart jsonb;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; BEGIN
  IF NOT (binding->'item') ? 'returned' THEN
    RETURN north_star_internal.open_item_post_base_plan(binding,company,item_id,facts,components); END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND (components IS DISTINCT FROM '[]'::jsonb OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=
        (t,e,north_star_internal.tax_live_assessment(company,l->>'billEntity',(l->>'billId')::uuid)) WHERE a.tax_total>0)) THEN
    RAISE EXCEPTION 'supplierCredit.taxed'; END IF;
  IF goods IS NULL OR goods->>'returnId' IS NULL OR goods->'lines'='[]'::jsonb THEN RAISE EXCEPTION 'supplierCredit.returnMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'document' IS DISTINCT FROM goods->>'returnId') THEN
    RAISE EXCEPTION 'supplierCredit.lineOfAnotherReturn'; END IF;
  -- A company without stock in its books: nothing ever waits there, billed or not.
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN
    RAISE EXCEPTION 'supplierCredit.stockNotInBooks'; END IF;
  -- Not billed when they went back, or sent back before stock was in the books.
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE NOT l ? 'movementId') THEN RAISE EXCEPTION 'supplierCredit.nothingWaits'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l GROUP BY l->>'movementId' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'supplierCredit.lineTwice'; END IF;
  IF goods->>'supplier' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'supplier' IS DISTINCT FROM goods->>'supplier') THEN
    RAISE EXCEPTION 'supplierCredit.supplierDiffers'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'currency' IS DISTINCT FROM facts->>'currency') THEN
    RAISE EXCEPTION 'supplierCredit.currencyDiffers'; END IF;
  IF facts->>'day' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE (facts->>'day')::date<(l->>'day')::date) THEN
    RAISE EXCEPTION 'supplierCredit.beforeReturn'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'quantity')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.quantityMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'credited')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.amountMissing'; END IF;
  SELECT l INTO over FROM jsonb_array_elements(goods->'lines') l
    WHERE (l->>'quantity')::numeric>(l->>'sentBack')::numeric-(l->>'usedUnits')::numeric ORDER BY l->>'lineId' LIMIT 1;
  IF over IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.moreThanReturned: % %',
    trim_scale((over->>'sentBack')::numeric-(over->>'usedUnits')::numeric),trim_scale((over->>'quantity')::numeric); END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  -- A difference needs its account: without one the credit is refused, even where
  -- this one happens to have none, so a company sets it up once.
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,variance) AND a.active) THEN
    RAISE EXCEPTION 'supplierCredit.accountMissing'; END IF;
  SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric
        +coalesce((SELECT sum((a->>'nonRecoverable')::numeric) FROM jsonb_array_elements(facts->'allocations') a WHERE a->>'lineId'=l->>'lineId'),0),minor)::text,
      'clearingMinor',north_star_internal.stock_live_part((l->>'sentBack')::numeric,(l->>'dueMinor')::numeric,
        (l->>'usedUnits')::numeric,(l->>'usedMinor')::numeric,(l->>'quantity')::numeric)::text) ORDER BY l->>'lineId') INTO lines
    FROM jsonb_array_elements(goods->'lines') l;
  -- The plan of any credit checks dates, books, scale and the payable; its one
  -- counter leg is replaced by what the goods wait at, and what is between.
  plan:=north_star_internal.open_item_post_base_plan(binding,company,item_id,facts-'returnedGoods',components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'supplierCredit.notInBooks'; END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,'amount',c.amount::text,'side','C') ORDER BY a.account_id)
      FILTER (WHERE c.amount>0),sum(c.amount) INTO clearing,total
    FROM (SELECT (l->>'accountId')::uuid AS account_id,sum((l->>'clearingMinor')::bigint) AS amount FROM jsonb_array_elements(lines) l GROUP BY 1) c
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF total IS DISTINCT FROM (SELECT sum((l->>'clearingMinor')::bigint) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'supplierCredit.accountInactive'; END IF;
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE l->>'roleId'='northstar.ledger:role.tax_recoverable' AND l->>'side'='C';
  IF control->>'side' IS DISTINCT FROM 'D'
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l)
       + (SELECT coalesce(sum((l->>'amount')::bigint),0) FROM jsonb_array_elements(taxes) l)
     OR (SELECT count(*) FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance)<>1
     OR jsonb_array_length(plan->'legs')<>2+jsonb_array_length(taxes) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  difference:=total-(SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l);
  -- By what the goods were marked with when they came in; without any mark the one line there always was.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE north_star_internal.stock_mark(company,(l->>'movementId')::uuid) IS NOT NULL) THEN
    SELECT coalesce(jsonb_agg(v||jsonb_build_object('amount',abs(d.net)::text,'side',CASE WHEN d.net>0 THEN 'D' ELSE 'C' END)
          ||CASE WHEN d.own IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',d.own) END ORDER BY d.own::text COLLATE "C" NULLS FIRST),'[]') INTO apart
      FROM (SELECT north_star_internal.stock_mark(company,(l->>'movementId')::uuid) AS own,sum((l->>'clearingMinor')::bigint-(l->>'creditedMinor')::bigint) AS net
          FROM jsonb_array_elements(lines) l GROUP BY 1) d CROSS JOIN jsonb_array_elements(plan->'legs') v WHERE d.net<>0 AND v->>'roleId'=variance; END IF;
  -- Each tax goes back to the account the bill booked it on, whatever account is
  -- chosen for it today (as 0297 does for a customer's credit).
  FOR tax_leg IN SELECT l FROM jsonb_array_elements(taxes) l LOOP
    SELECT array_agg(DISTINCT l.account_id),min(a.account_code||' '||a.label) FILTER (WHERE NOT a.active) INTO kept,retired
      FROM (SELECT DISTINCT g->>'billEntity' AS entity,(g->>'billId')::uuid AS record FROM jsonb_array_elements(goods->'lines') g) b
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code,x.entry_kind)=
        (t,e,company,b.entity,b.record,'openItem.issue','posting')
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.role_id,l.qualifier,l.side)=
        (t,e,x.entry_id,tax_leg->>'roleId',tax_leg->>'qualifier','D')
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id);
    IF coalesce(cardinality(kept),0)<>1 THEN RAISE EXCEPTION 'supplierCredit.taxAccount'; END IF;
    IF retired IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.taxAccountRetired: %',retired; END IF;
    booked:=booked||jsonb_build_array(tax_leg||jsonb_build_object('accountId',kept[1])); END LOOP;
  plan:=(plan-'postingDigest')||jsonb_build_object('returnedGoods',goods||jsonb_build_object('lines',lines,'differenceMinor',difference::text),
    'legs',jsonb_build_array(control)||coalesce(clearing,'[]')||booked||CASE WHEN apart IS NOT NULL THEN apart WHEN difference=0 THEN '[]'::jsonb ELSE (
      SELECT jsonb_build_array(l||jsonb_build_object('amount',abs(difference)::text,'side',CASE WHEN difference>0 THEN 'D' ELSE 'C' END))
        FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance) END);
  RETURN plan||jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0322's posting body; the credit says the same claimed part as the reckoning now.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; credit jsonb; again jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > north_star_internal.ledger_civil_date(facts->>'day'))) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE assessment.tax_point END)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,CASE item->>'direction' WHEN 'payable' THEN 'input' ELSE 'output' END,tax->>'effect',subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE north_star_internal.ledger_civil_date(coalesce(facts->>'taxPoint',facts->>'day')) END)
        OR NOT tax ? 'fromInvoice' AND assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF tax ? 'fromInvoice' THEN
      -- The evidence is that of the invoice this credit names, line for line,
      -- and says what the same reckoning says now.
      credit := north_star_internal.open_item_credit_tax_lines(item,storage,item_id,company);
      again := north_star_internal.tax_compute_credit(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid,item_id,
        facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(item->>'scale')::int,credit->'lines',tax->>'direction')->'components';
      IF assessment.credited_assessment_id IS DISTINCT FROM north_star_internal.tax_live_assessment(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid)
         OR (assessment.credited_assessment_id IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(credit->'lines') l FULL JOIN
          (SELECT * FROM platform.document_tax_lines d WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) d
            ON d.line_id=(l->>'lineId')::uuid
          WHERE (d.credited_line_id,d.base) IS DISTINCT FROM ((l->>'creditedLine')::uuid,(l->>'base')::numeric)))
         OR (SELECT coalesce(jsonb_object_agg(c->>'componentId',ARRAY[trim_scale((c->>'tax')::numeric),trim_scale((c->>'recoverable')::numeric)]),'{}') FROM jsonb_array_elements(again) c)
           IS DISTINCT FROM (SELECT coalesce(jsonb_object_agg(c.component_id,ARRAY[trim_scale(c.tax),trim_scale(c.recoverable)]),'{}') FROM platform.document_tax_component_totals c
            WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id)) THEN
        RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    ELSIF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF NOT tax ? 'fromInvoice' AND EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope='line') assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF NOT tax ? 'fromInvoice' THEN PERFORM north_star_internal.tax_require_proofs(assessment,item,storage,facts->'lines'); END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.tax_plan_with_proofs(
    north_star_internal.open_item_post_plan(binding,company,item_id,facts,components),binding,storage,item_id,company,facts);
  -- The plan keeps each line within what was billed, so this can not happen; it
  -- is asked all the same, because a cent too much would be paid out.
  IF EXISTS (SELECT FROM jsonb_array_elements(again) c WHERE (c->>'tax')::numeric > (c->>'left')::numeric) THEN
    RAISE EXCEPTION 'tax.creditOverDocument'; END IF;
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(released,company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key),NULL); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;

-- 0322's preview; what a person may not read is taken out here, for every caller.
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,issue}'
    ELSE op->'openItem' END; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax ? 'fromInvoice' THEN
    SELECT north_star_internal.tax_compute_credit(company,coalesce(c->>'entity',binding#>>'{item,credits,invoice,entityId}'),(c->>'invoice')::uuid,item_id,
      facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(binding#>>'{item,scale}')::int,c->'lines',tax->>'direction') INTO assessment
      FROM (SELECT north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target'),item_id,company) AS c) stored
      -- A credit without an invoice, a date or a line is refused in words by the plan.
      WHERE c->>'invoice' IS NOT NULL AND facts->>'day' IS NOT NULL AND jsonb_array_length(c->'lines')>0;
    IF binding#>>'{item,direction}'='payable' THEN facts := facts || jsonb_build_object('allocations',coalesce(assessment->'parts','[]')); END IF;
  ELSIF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      north_star_internal.tax_with_proofs(exemptions,binding->'item',released,item_id,company,
        coalesce(facts->>'taxPoint',facts->>'day')::date,facts->'lines')) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      assessment := north_star_internal.tax_printed_figures(assessment,north_star_internal.open_item_printed_tax(binding,
        north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company),
        (tax->>'printedTaxLimitMinor')::int);
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_printed(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.bill_plan_told(north_star_internal.tax_plan_with_proofs(
    north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')),binding,
    north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company,facts),company)
    -- What a person reads beside the entry: each printed figure and ours.
    || CASE WHEN assessment ? 'printed' THEN jsonb_build_object('printedTax',assessment->'printed') ELSE '{}'::jsonb END; END $$;

-- 0297's review; the one row of the goods has a name of its own and no account.
CREATE OR REPLACE FUNCTION platform.open_item_issue_posting_review(released uuid, operation text, item_id uuid, company uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; rows jsonb; minor smallint; BEGIN
  plan := platform.open_item_post_preview(released, operation, item_id, company);
  SELECT jsonb_agg(leg || CASE WHEN leg ? 'goodsOfTheBill' THEN '{"code":"","label":"Goods on this bill","roleId":"northstar.ledger:role.cost_of_the_goods"}'::jsonb
        ELSE jsonb_build_object('code', a.account_code, 'label', a.label) END
      || CASE WHEN k.label IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taxName', k.label) END ORDER BY n)
    INTO rows FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY AS legs(leg,n)
    LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,(leg->>'accountId')::uuid)
    LEFT JOIN platform.tax_components k ON (k.tenant_id,k.environment_id,k.component_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),leg->>'qualifier')
    WHERE a.account_id IS NOT NULL OR leg ? 'goodsOfTheBill';
  rows := coalesce(rows,'[]');
  IF jsonb_array_length(rows) <> jsonb_array_length(plan->'legs') THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  SELECT minor_unit INTO STRICT minor FROM platform.ledger_currencies WHERE currency_code = plan->>'currency';
  RETURN plan || jsonb_build_object('legs',rows,'minorUnit',minor); END $$;

-- 0394's accounts of a credited bill's lines; a bill at its goods' own price, whose tax went
-- into them, is refused under its own name.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_credited_roles(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; names jsonb; billed uuid; entry uuid;
  payable boolean := item->>'direction' = 'payable'; issued jsonb; rule jsonb; chosen text; col text; lines jsonb; taken jsonb; ours jsonb; books jsonb; minor smallint;
  assessed uuid; kept jsonb; BEGIN
  IF credits IS NULL THEN RETURN facts; END IF;
  names := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    names#>>ARRAY['at', credits->>'invoiceRelationId'], names->>'table') INTO billed USING t, e, item_id, company;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id, a.environment_id, a.company_id, a.entry_id, a.split) = (t, e, company, entry, 'bill')) THEN
    IF NOT EXISTS (SELECT FROM platform.bill_clearing_claims h JOIN platform.bill_clearing_settlements s USING (tenant_id, environment_id, company_id, claim_id)
        WHERE (h.tenant_id, h.environment_id, h.company_id, h.entity_id, h.record_id, h.reason_code) = (t, e, company, invoice->>'entityId', billed, 'openItem.issue')
          AND s.price_variance_minor <> 0) THEN RAISE EXCEPTION 'openItemPost.creditTaxInCost'; END IF;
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
  SELECT jsonb_object_agg(k.line_id, k.account_id) INTO kept FROM platform.open_item_line_accounts k
    WHERE (k.tenant_id, k.environment_id, k.company_id, k.entry_id) = (t, e, company, entry);
  IF kept IS NOT NULL THEN
    -- SMALL-CURES-1: a line that said only its account was booked as that account's kind.
    SELECT jsonb_object_agg(l.key, l.value || CASE WHEN kept ? l.key THEN jsonb_build_object('account', kept->l.key, 'role',
          coalesce(nullif(l.value->>'role', ''), (SELECT x.kind_role_id FROM platform.ledger_accounts x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,(kept->>l.key)::uuid)))) ELSE '{}'::jsonb END) INTO lines
      FROM jsonb_each(lines) l; END IF;
  assessed := north_star_internal.tax_live_assessment(company, invoice->>'entityId', billed);
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_entries x JOIN platform.ledger_currencies c USING (currency_code)
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
  -- Tax nobody claims back is part of what a supplier's line cost.
  SELECT jsonb_object_agg(role, amount) INTO ours FROM (
    SELECT coalesce(l.value->>'role', '') || coalesce(' ' || (l.value->>'account'), '') AS role, north_star_internal.ledger_minor_units(sum((l.value->>'amount')::numeric
        + CASE WHEN payable THEN coalesce((SELECT sum(p.non_recoverable) FROM platform.document_tax_line_components p
            WHERE (p.tenant_id, p.environment_id, p.assessment_id, p.line_id) = (t, e, assessed, l.key::uuid)), 0) ELSE 0 END), minor) AS amount
      FROM jsonb_each(lines) l GROUP BY 1) s WHERE amount <> 0;
  SELECT jsonb_object_agg(role_id, amount) INTO books FROM (
    SELECT l.role_id || CASE WHEN kept IS NULL THEN '' ELSE ' ' || l.account_id END AS role_id, sum(CASE l.side WHEN CASE WHEN payable THEN 'D' ELSE 'C' END THEN l.amount ELSE -l.amount END)::bigint AS amount FROM platform.ledger_lines l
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
        coalesce(lines#>>ARRAY[taken->>(l->>'lineId'), 'role'], l->>'role'))
        || CASE WHEN lines#>ARRAY[taken->>(l->>'lineId'), 'account'] IS NULL THEN '{}'::jsonb
          ELSE jsonb_build_object('account', lines#>ARRAY[taken->>(l->>'lineId'), 'account']) END ORDER BY n), '[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END $$;

-- 0384's check of stock against the books, whole, but for the last goods of an item.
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
  -- once every unit is gone. TAX-IN-COST-1: or the return that took the last of the item took
  -- what stock held, off by rounding only; the rule of that return itself says so.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    CROSS JOIN LATERAL (SELECT r.minor+north_star_internal.bill_price_on(c,r.movement_id) AS minor) worth
    GROUP BY 1,worth.minor,r.quantity_delta HAVING CASE WHEN -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)
      THEN sum(f.quantity_delta)<>-r.quantity_delta OR NOT north_star_internal.stock_return_rounded(c,coalesce(o.reverses,o.movement_id),sum(f.minor)+worth.minor) ELSE false END),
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
        AND NOT EXISTS (SELECT FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z WHERE z.account<>x.account_id)
        AND (x.role_id,x.side,x.amount)=(coalesce((SELECT z.role FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z),
          CASE WHEN north_star_internal.stock_opening_booked(c,f.transaction_id)
          THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END),CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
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

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='north_star_internal'
      AND p.proname IN ('bill_tax_claims','bill_cost_told','bill_plan_told','stock_bill_left','stock_bills_taxed','stock_return_one_bill','stock_return_last','stock_return_shares','stock_return_rounded') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,north_star_runtime,north_star_module_runtime',f); END LOOP; END $$;
