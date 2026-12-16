-- BILL-CLAIM-ISSUE-EXACT-1: the approved issue of an exact, full-quantity,
-- untaxed stock bill clears its receipts. One plan for preview and post; one
-- claim per issue grant; one writer call. The bill must match its receipts
-- under the release's installed receipt comparison: supplier, order line,
-- item, unit, currency, saved amount and unit price. Price or tax variance,
-- partial quantity, mixed or charge lines, a mismatched or undeclared
-- comparison and a held receipt stay refused by the ACCT-DOC-CORE stock
-- expense guard, unchanged. Void of a claimed bill refuses until BC-2 adds
-- the void claim.
--
-- The three existing functions are moved, not replaced: each moved body still
-- runs on every path, so its guards and their controls stay live. A wrapper
-- takes the old name and only adds the claim.

-- 1. The installed receipt comparison (BILL-CLAIM §10). Every role comes from
-- the active release's own definition and storage, and only when the caller's
-- binding and storage are that release's: the published receipt comparison
-- (supplier on the order), the receipt's one matched progress link (origin
-- order line, item references, units) and the bill line's one reference to
-- the order line. Anything missing or ambiguous is NULL: "not this route".
CREATE FUNCTION north_star_internal.bill_issue_storage_table(storage jsonb, entity text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') x
  WHERE x->>'entityId'=entity AND x ? 'legalEntity' $$;
CREATE FUNCTION north_star_internal.bill_issue_storage_relation(storage jsonb, relation text, source text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') x
  WHERE x->>'relationId'=relation AND x->>'sourceEntityId'=source $$;
CREATE FUNCTION north_star_internal.bill_issue_storage_field(storage jsonb, entity text, field text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT c->>'physicalName' FROM jsonb_array_elements(storage->'entities') x, jsonb_array_elements(x->'columns') c
  WHERE x->>'entityId'=entity AND x ? 'legalEntity' AND c->>'canonicalFieldId'=field $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_storage_table(jsonb,text),
  north_star_internal.bill_issue_storage_relation(jsonb,text,text),
  north_star_internal.bill_issue_storage_field(jsonb,text,text)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE FUNCTION north_star_internal.bill_issue_exact_terms(binding jsonb, storage jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  bill text:=binding#>>'{item,entityId}'; bill_line text:=binding#>>'{item,lines,entityId}';
  released uuid; def jsonb; posting jsonb; link jsonb; measure jsonb;
  receipt_line text; order_line text; order_head text; party text; bill_order text; terms jsonb; BEGIN
  IF stock IS NULL OR bill_line IS NULL THEN RETURN NULL; END IF;
  SELECT p.release_id,convert_from(v.desired_state,'UTF8')::jsonb INTO released,def
    FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.release_id)
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF def->>'languageVersion' IS DISTINCT FROM 'v6'
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.operation-catalog')->'operations') op
        WHERE op->>'lifecycle'='active' AND binding IN (op->'openItem',op#>'{openItem,issue}'))
     OR north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.storage-target') IS DISTINCT FROM storage THEN
    RETURN NULL; END IF;
  SELECT p INTO posting FROM jsonb_array_elements(def->'openItemPostings') p
    WHERE p->>'openItemEntityId'=bill AND p->>'id'=binding#>>'{item,posting,id}';
  IF posting->'receiptComparison' IS NULL
     OR (posting#>>'{counterRole,stockLines,receiptLink}',posting#>>'{counterRole,stockLines,itemFieldId}',
         posting#>>'{counterRole,stockLines,quantityFieldId}')
        IS DISTINCT FROM (stock->>'receiptLink',stock->>'itemFieldId',stock->>'quantityFieldId') THEN
    RETURN NULL; END IF;
  SELECT r#>>'{targetEntity,targetId}' INTO receipt_line FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r#>>'{sourceEntity,targetId}'=bill_line;
  IF (SELECT count(*) FROM jsonb_array_elements(def->'progressLinks') l WHERE l->>'targetLineType'=receipt_line)<>1 THEN
    RETURN NULL; END IF;
  SELECT l INTO link FROM jsonb_array_elements(def->'progressLinks') l WHERE l->>'targetLineType'=receipt_line;
  SELECT m INTO measure FROM jsonb_array_elements(def->'progressMeasures') m WHERE m->>'id'=link->>'measureId';
  IF NOT link ? 'referenceMatch' OR link ? 'kind' OR measure#>>'{cap,kind}' IS DISTINCT FROM 'storedField'
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(def->'relations') r
       WHERE r->>'relationId'=link->>'lineParentRelation' AND r#>>'{sourceEntity,targetId}'=receipt_line
         AND r#>>'{targetEntity,targetId}'=link->>'targetHeaderType') THEN
    RETURN NULL; END IF;
  order_line:=measure->>'sourceLineType';
  SELECT r#>>'{targetEntity,targetId}' INTO order_head FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=measure->>'sourceParentRelation' AND r#>>'{sourceEntity,targetId}'=order_line
      AND r->>'ownership'='parentScopedChild';
  SELECT r#>>'{targetEntity,targetId}' INTO party FROM jsonb_array_elements(def->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,counterpartyRelationId}' AND r#>>'{sourceEntity,targetId}'=bill
      AND r->>'ownership'='reference';
  -- The supplier on the order is the published comparison's, never inferred.
  IF party IS NULL OR NOT EXISTS (SELECT FROM jsonb_array_elements(def->'relations') r
      WHERE r->>'relationId'=posting#>>'{receiptComparison,orderAccountRelationId}'
        AND r#>>'{sourceEntity,targetId}'=order_head AND r#>>'{targetEntity,targetId}'=party
        AND r->>'lifecycle'='active' AND r->>'required'='true' AND r->>'ownership'='reference'
        AND r->>'cardinality'='manyToOne') THEN
    RETURN NULL; END IF;
  -- The bill line names its order line through exactly one reference.
  IF (SELECT count(*) FROM jsonb_array_elements(def->'relations') r
      WHERE r#>>'{sourceEntity,targetId}'=bill_line AND r#>>'{targetEntity,targetId}'=order_line
        AND r->>'lifecycle'='active' AND r->>'ownership'='reference')<>1 THEN
    RETURN NULL; END IF;
  SELECT r->>'relationId' INTO bill_order FROM jsonb_array_elements(def->'relations') r
    WHERE r#>>'{sourceEntity,targetId}'=bill_line AND r#>>'{targetEntity,targetId}'=order_line
      AND r->>'lifecycle'='active' AND r->>'ownership'='reference' AND r->>'required'='true'
      AND r->>'cardinality'='manyToOne';
  terms:=jsonb_build_object('measureId',measure->>'id','linkId',link->>'id',
    'receiptEntity',link->>'targetHeaderType','receiptLineEntity',receipt_line,'orderEntity',order_head,
    'billTable',north_star_internal.bill_issue_storage_table(storage,bill),
    'billParty',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,counterpartyRelationId}',bill),
    'lineTable',north_star_internal.bill_issue_storage_table(storage,bill_line),
    'lineParent',north_star_internal.bill_issue_storage_relation(storage,binding#>>'{item,lines,relationId}',bill_line),
    'lineOrder',north_star_internal.bill_issue_storage_relation(storage,bill_order,bill_line),
    -- The bill's unit and unit price are the published charge columns
    -- (editable-charge.ts chargeColumns), as the stored comparison reads them.
    'lineUnit',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_unit'),
    'linePrice',north_star_internal.bill_issue_storage_field(storage,bill_line,replace(bill_line,':entity.',':field.')||'_price'),
    'receiptTable',north_star_internal.bill_issue_storage_table(storage,receipt_line),
    'receiptOrigin',north_star_internal.bill_issue_storage_relation(storage,link->>'sourceRelation',receipt_line),
    'receiptItem',north_star_internal.bill_issue_storage_relation(storage,link#>>'{referenceMatch,targetReference}',receipt_line),
    'receiptUnit',north_star_internal.bill_issue_storage_field(storage,receipt_line,link->>'unitField'),
    'orderLineTable',north_star_internal.bill_issue_storage_table(storage,order_line),
    'orderLineParent',north_star_internal.bill_issue_storage_relation(storage,measure->>'sourceParentRelation',order_line),
    'orderLineItem',north_star_internal.bill_issue_storage_relation(storage,link#>>'{referenceMatch,sourceReference}',order_line),
    'orderLineUnit',north_star_internal.bill_issue_storage_field(storage,order_line,measure->>'unitField'),
    'orderTable',north_star_internal.bill_issue_storage_table(storage,order_head),
    -- The order's currency is its published currency column
    -- (posted-delivery.ts receiptOrderCurrency), as the matcher reads it.
    'orderCurrency',north_star_internal.bill_issue_storage_field(storage,order_head,replace(order_head,':entity.',':field.')||'_currency'),
    'orderParty',north_star_internal.bill_issue_storage_relation(storage,posting#>>'{receiptComparison,orderAccountRelationId}',order_head));
  IF EXISTS (SELECT FROM jsonb_each(terms) x WHERE jsonb_typeof(x.value)<>'string') THEN RETURN NULL; END IF;
  RETURN terms; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_exact_terms(jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 2. The receipt claims an exact bill makes, from the saved lines only, with
-- the first guard that refuses. Owner-only: it names receipts and balances.
CREATE FUNCTION north_star_internal.bill_issue_exact_review(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text; terms jsonb;
  supplier text; matched jsonb; hit jsonb; saved_line jsonb; posted jsonb;
  quantities jsonb; cur text:=facts->>'currency'; scale smallint;
  saved jsonb; claims jsonb:='[]'; grp record; share record; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR binding ? 'tax' OR stock IS NULL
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

  -- Held-free, full quantity: each receipt is unretired and this bill takes
  -- all of what is still open on it, at exactly its share of the cost.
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
    IF grp.billed<>grp.open_quantity THEN
      RETURN jsonb_build_object('refused','billClaim.partialQuantity'); END IF;
    IF grp.cents<>grp.open_minor THEN
      RETURN jsonb_build_object('refused','billClaim.partialCost'); END IF;
    FOR share IN SELECT * FROM north_star_internal.bill_clearing_relief(grp.open_quantity,grp.open_minor,grp.items) LOOP
      IF share.clearing_minor IS DISTINCT FROM (SELECT (s->>'cents')::bigint FROM jsonb_array_elements(saved) s
          WHERE s->>'id'=share.bill_line_id::text) THEN
        RETURN jsonb_build_object('refused','billClaim.lineShare'); END IF;
      SELECT x INTO hit FROM jsonb_array_elements(matched) x WHERE x->>'id'=share.bill_line_id::text;
      claims:=claims || jsonb_build_array(jsonb_build_object(
        'lineId',share.bill_line_id,'movementId',grp.movement_id,
        'quantity',(SELECT s->>'quantity' FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text),
        'clearingMinor',share.clearing_minor::text,'clearingAccountId',grp.clearing_account_id,
        'originalEntryId',grp.original_entry_id,'originalLine',grp.original_line_number,
        'openQuantity',trim_scale(grp.open_quantity)::text,'openMinor',grp.open_minor::text,
        'supplierId',supplier,'orderId',hit->>'orderId','orderLineId',hit->>'orderLineId',
        'receiptLineId',hit->>'receipt','unit',hit->>'billUnit')); END LOOP; END LOOP;
  IF jsonb_array_length(claims)<>jsonb_array_length(facts->'lines') THEN
    RETURN jsonb_build_object('refused','billClaim.linesChanged'); END IF;

  -- The matcher's own read of each posted receipt (0171), then its line
  -- checks (match-variance.ts): the posted currency and unit, the saved amount
  -- as quantity x unit price rounded once at the currency scale, and no price
  -- difference from the receipt's unit cost, so nothing can be held.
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
    IF (hit->>'billPrice')::numeric<>(posted->0->>'unit_cost')::numeric THEN
      RETURN jsonb_build_object('refused','billClaim.priceVariance'); END IF; END LOOP;
  RETURN jsonb_build_object('claims',(SELECT jsonb_agg(c ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_exact_review(jsonb,jsonb,uuid,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- NULL means "not this route": the caller's plan then refuses or posts as before.
CREATE FUNCTION north_star_internal.bill_issue_exact_claims(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.bill_issue_exact_review(binding,storage,item_id,company,facts)->'claims' $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_exact_claims(jsonb,jsonb,uuid,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- The rows the comparison read stay put until commit: the bill's lines, the
-- order lines, the orders and the receipt lines, in that order (as the stored
-- comparison locks them), each set by record id.
CREATE FUNCTION north_star_internal.bill_issue_exact_lock(binding jsonb, storage jsonb, company uuid, claims jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  terms jsonb:=north_star_internal.bill_issue_exact_terms(binding,storage); s record; BEGIN
  IF terms IS NULL THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  FOR s IN SELECT * FROM (VALUES (1,'lineTable','lineId'),(2,'orderLineTable','orderLineId'),
      (3,'orderTable','orderId'),(4,'receiptTable','receiptLineId')) v(n,tbl,id) ORDER BY n LOOP
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND record_id=ANY($4) ORDER BY record_id FOR SHARE',terms->>s.tbl)
      USING t,e,company,ARRAY(SELECT DISTINCT (c->>s.id)::uuid FROM jsonb_array_elements(claims) c); END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_exact_lock(jsonb,jsonb,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 3. Facts carry the claims, so preview and post read one set.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_saved_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb:=north_star_internal.open_item_post_saved_facts(binding,storage,item_id,company); claims jsonb; BEGIN
  claims:=north_star_internal.bill_issue_exact_claims(binding,storage,item_id,company,facts);
  RETURN CASE WHEN claims IS NULL THEN facts ELSE facts || jsonb_build_object('billClaims',claims) END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 4. The plan: the counter plan prices the payable; the claimed lines debit
-- their stored clearing accounts instead of a counter role. The claims, with
-- the open balance and comparison each was taken from, are inside the posting
-- digest that the approver confirms.
ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_counter_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=facts->'billClaims'; saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF components IS DISTINCT FROM '[]'::jsonb OR binding ? 'tax'
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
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
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,
      'amount',c.amount::text,'side','D') ORDER BY a.account_id) INTO clearing
    FROM (SELECT (x->>'clearingAccountId')::uuid AS account_id,sum((x->>'clearingMinor')::bigint) AS amount
          FROM jsonb_array_elements(claims) x GROUP BY 1) c
    JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF control->>'side' IS DISTINCT FROM 'C'
     OR jsonb_array_length(coalesce(clearing,'[]')) IS DISTINCT FROM
        (SELECT count(DISTINCT x->>'clearingAccountId')::int FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((x->>'clearingMinor')::bigint) FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'amount')::bigint) FROM jsonb_array_elements(plan->'legs') l
          WHERE l->>'side'='D') THEN
    RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
  -- The approver confirms the claims through the digest only. The runtime's
  -- review shows the ledger legs, never the receipts, splits or balances; the
  -- post settles from its own locked facts.
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control));
  RETURN plan || jsonb_build_object('postingDigest',
    encode(sha256(convert_to((plan || jsonb_build_object('claims',claims))::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 5. The issuer's claim arm (BILL-CLAIM 4.3).
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.bill_clearing_claims;
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

-- 6. The post. The confirmed v2 body moves to north_star_internal under its own
-- name (it qualifies a parameter as open_item_post.item_id), after the v1/void
-- body there steps aside. The runtime keeps exactly its one entry point.
ALTER FUNCTION north_star_internal.open_item_post(uuid,uuid,text,uuid) RENAME TO open_item_post_v1;
ALTER FUNCTION platform.open_item_post(uuid,uuid,text,uuid) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post(uuid,uuid,text,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- Until BC-2's void claim, a claimed bill's mirror would release no receipt.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    RAISE EXCEPTION 'billClaim.voidUnavailable'; END IF;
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
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,'[]');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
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
        (c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,(c->>'clearingMinor')::bigint,0,0
      FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId'; END IF; END $$;
REVOKE ALL ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC,north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) TO north_star_runtime;

-- 7. At commit, per claim: its entry moves each designated account by exactly
-- the settled amount, and no receipt is relieved past what it holds. This
-- route takes the whole receipt, so each one it touches ends fully billed.
CREATE FUNCTION north_star_internal.bill_claim_complete() RETURNS trigger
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
       GROUP BY 1) settled USING (account_id)
      WHERE posted.net IS DISTINCT FROM settled.net) THEN
    RAISE EXCEPTION 'billClaim.clearingMismatch'; END IF;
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
        AND (used.units IS DISTINCT FROM r.quantity OR used.cents IS DISTINCT FROM r.amount_minor)) THEN
    RAISE EXCEPTION 'billClaim.reliefExceeded'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_claim_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bill_claim_complete AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_claim_complete();

-- The deferred checks run at the runtime's commit, which cannot read the
-- dispositions or grants they compare; like every other ledger trigger
-- (e.g. stock_movement_complete) they read as their owner. No one can call a
-- trigger function directly.
ALTER FUNCTION north_star_internal.bill_claim_posted() SECURITY DEFINER;
