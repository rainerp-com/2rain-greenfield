-- ORDER-SHIPMENT-BOOKS-1. Extend the stock adapter (0146) to the released
-- shipment effect. Setup opts each enrolled company in explicitly. The asset
-- stays protected, and cost of sales never opens or consumes a clearing right.
CREATE TABLE platform.stock_cost_of_sales_accounts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, cost_account uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies,
  FOREIGN KEY (tenant_id,environment_id,company_id,cost_account)
    REFERENCES platform.ledger_accounts(tenant_id,environment_id,company_id,account_id)
);
ALTER TABLE platform.stock_cost_of_sales_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_cost_of_sales_accounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_cost_of_sales_accounts FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_cost_of_sales_accounts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

CREATE FUNCTION north_star_internal.stock_designate_cost_of_sales(c uuid,account uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.stock_cutover_key(t,e,c));
  PERFORM FROM platform.stock_accounting_companies b JOIN platform.ledger_accounts l USING(tenant_id,environment_id,company_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(t,e,c,account)
      AND l.active AND l.kind_role_id='northstar.ledger:role.cost_of_sales'
      AND account NOT IN (b.asset_account,b.clearing_account) FOR SHARE OF l;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  INSERT INTO platform.stock_cost_of_sales_accounts VALUES(t,e,c,account) ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id,cost_account)=(t,e,c,account))
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_designate_cost_of_sales(uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- Called under the item locks, only for a fresh shipment.
-- Value the whole document from booked integer minor units, never from a sale price.
CREATE FUNCTION north_star_internal.stock_ship_relief(t uuid,e uuid,c uuid,tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; pools jsonb; cur text; minor_digits smallint;
  valid boolean; expected bigint; written bigint; denom numeric; shared_d numeric:=1; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  -- Include every affected item's history across locations. A neutral transfer cannot fund
  -- relief. Any missing evidence, unbooked dependency or mixed currency refuses the document.
  WITH demand AS (
    SELECT item_id,min(base_unit_id) AS unit,-sum(quantity_delta) AS needed,count(*) AS lines,
      count(DISTINCT base_unit_id)=1 AND bool_and(effect='shipment' AND disposition='complete'
        AND quantity_delta<0 AND reversal_of_movement_id IS NULL) AS fresh
    FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
    GROUP BY item_id
  ), history AS (
    SELECT m.item_id,m.movement_id,m.quantity_delta,k.currency,k.minor_scale,k.minor_delta,
      m.effect IN ('transferIn','transferOut') AS transfer,
      m.base_unit_id=d.unit AND CASE WHEN m.effect IN ('transferIn','transferOut')
        THEN m.disposition='quantityOnly' AND o.disposition='neutralTransfer' AND k.movement_id IS NULL
        ELSE m.effect IN ('receipt','shipment') AND m.disposition='complete'
          AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
          AND k.minor_delta*m.quantity_delta>=0 AND k.currency=o.currency_code AND k.minor_scale=lc.minor_unit
          AND m.movement_id=ANY(o.movement_ids)
          AND (o.disposition='posted' OR (o.disposition='zeroValue' AND k.minor_delta=0)
            OR (o.disposition='held' AND r.entry_id IS NOT NULL AND r.currency_code=k.currency)) END AS funded,
      sum(m.quantity_delta) FILTER (WHERE m.disposition<>'quantityOnly') OVER book_order AS running_q,
      sum(k.minor_delta) OVER book_order AS running_minor
    FROM platform.inventory_movement_facts m JOIN demand d ON d.item_id=m.item_id
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_currencies lc ON lc.currency_code=k.currency
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.transaction_id<>tx
    WINDOW book_order AS (PARTITION BY m.item_id ORDER BY m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' ELSE m.effect END) COLLATE "C",
          m.source_record_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)
  ), balances AS (
    SELECT item_id,min(currency) AS currency,min(minor_scale) AS digits,
      sum(quantity_delta) AS available,sum(minor_delta) AS capacity,
      count(*)=count(DISTINCT movement_id) AND count(DISTINCT currency)=1
        AND coalesce(sum(quantity_delta) FILTER (WHERE transfer),0)=0
        AND bool_and(funded IS TRUE AND (transfer OR (running_q>=0 AND running_minor>=0
          AND (running_q<>0 OR running_minor=0))) IS TRUE) AS complete
    FROM history GROUP BY item_id
  )
  SELECT jsonb_agg(jsonb_build_object('item',d.item_id,'qty',trunc(b.available*quantum),
      'capacity',b.capacity,'exhausted',d.needed=b.available)),min(b.currency),min(b.digits),sum(d.lines),
    count(DISTINCT b.currency)=1 AND bool_and((d.fresh AND b.complete AND b.capacity>=0 AND d.needed<=b.available) IS TRUE)
    INTO pools,cur,minor_digits,expected,valid
    FROM demand d LEFT JOIN balances b USING(item_id);
  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  -- The common denominator makes both the half-up target and every remainder
  -- comparison exact. Bound its size before products approach numeric's limit.
  FOR denom IN SELECT DISTINCT p.qty FROM jsonb_to_recordset(pools) p(qty numeric,exhausted boolean)
      WHERE NOT p.exhausted LOOP
    shared_d:=lcm(shared_d,denom);
    IF length(shared_d::text)>32768 THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF; END LOOP;

  -- As in allocateRelief, exhausted items each return exactly their remaining cents.
  -- The open items share one round. Skip a row when its item's capacity is spent.
  WITH exact AS (
    SELECT m.movement_id,m.source_line_id,m.quantity_delta,p.item,p.capacity,
      CASE WHEN p.exhausted THEN p.item END AS bucket,
      CASE WHEN p.exhausted THEN p.qty ELSE shared_d END AS divisor,
      p.capacity*quantum AS unit_n,p.qty*('1'||repeat('0',minor_digits))::numeric AS value_d,
      trunc(m.quantity_delta*quantum)*p.capacity AS value_n,p.qty
    FROM platform.inventory_movement_facts m
    JOIN jsonb_to_recordset(pools) p(item uuid,qty numeric,capacity numeric,exhausted boolean) ON p.item=m.item_id
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
  ), shares AS (
    SELECT *,div(-value_n,qty) AS base_minor,mod(-value_n,qty)*div(divisor,qty) AS remainder_n,
      gcd(unit_n,value_d) AS unit_g,gcd(value_n,value_d) AS value_g
    FROM exact
  ), candidates AS (
    SELECT *,remainder_n>0 AND row_number() OVER (PARTITION BY item ORDER BY remainder_n DESC,source_line_id)
      <=capacity-sum(base_minor) OVER (PARTITION BY item) AS eligible,
      div(2*sum(remainder_n) OVER (PARTITION BY bucket)+divisor,2*divisor) AS residual
    FROM shares
  ), ranked AS (
    SELECT *,row_number() OVER (PARTITION BY bucket ORDER BY eligible DESC,remainder_n DESC,source_line_id) AS rank
    FROM candidates
  )
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,minor_digits,-base_minor-CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(quantity_delta),
      jsonb_build_object('n',div(unit_n,unit_g)::text,'d',div(value_d,unit_g)::text),
      jsonb_build_object('n',div(value_n,value_g)::text,'d',div(value_d,value_g)::text)
    FROM ranked WHERE eligible OR rank>residual;
  GET DIAGNOSTICS written=ROW_COUNT;
  IF written<>expected THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  RETURN cur; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_ship_relief(uuid,uuid,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; expense uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts
        WHERE (tenant_id,environment_id,company_id,transaction_id,effect)=(t,e,c,tx,'shipment')) THEN
      SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN expense IS NULL THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',coalesce(expense,b.clearing_account),
          'roleId',CASE WHEN expense IS NULL THEN 'northstar.ledger:role.accrued_liability' ELSE 'northstar.ledger:role.cost_of_sales' END,
          'side',CASE WHEN expense IS NULL THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,original,north_star_internal.ledger_entry_digest(c,'posting',cur,
      north_star_internal.ledger_business_day(c,instant),legs,prov));
  entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN original IS NULL THEN legs END,prov,original);
  -- GRNI entitlements: a fresh receipt opens one per booked movement, at its clearing line (asset line + 1).
  IF original IS NULL AND expense IS NULL THEN
    INSERT INTO platform.stock_clearing_entitlements(tenant_id,environment_id,company_id,movement_id,transaction_id,
      original_entry_id,original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,base_unit_id,
      source_entity_id,source_record_id,source_line_id)
      SELECT t,e,c,m.movement_id,tx,entry,2*row_number() OVER (ORDER BY m.source_line_id),b.clearing_account,cur,
        k.minor_delta::bigint,m.quantity_delta,m.item_id,m.base_unit_id,m.source_entity_id,m.source_record_id,m.source_line_id
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0
        ORDER BY m.source_line_id; END IF;
  RETURN entry; END $$;

-- In this adapter source types are goodsReceipt and shipment. The IDs are
-- the document and line UUIDs. Match compareInventoryMovementOrderEntries
-- even when the two instants tie, independently of database locale.
CREATE FUNCTION north_star_internal.stock_require_append(t uuid,e uuid,c uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' ELSE m.effect END) COLLATE "C",
          m.source_record_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' ELSE x.effect END) COLLATE "C",
          x.source_record_id,x.source_line_id,x.effect COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- A held inflow or reversal may have acquired a journal on a later
  -- business day. Neither relief nor a mirror can book ahead of that entry.
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts prior
      USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=(t,e,c,prior.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (x.effect='shipment' OR x.reversal_of_movement_id IS NOT NULL)
      AND north_star_internal.ledger_business_day(c,rel.accounting_instant)>north_star_internal.ledger_business_day(c,x.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.beforeFunding'; END IF; END $$;

-- A moving average consumes a share of every funded receipt, even if that
-- share rounds to zero. A positive aggregate alone cannot authorize removing
-- the receipt. Require the exact return of every later shipment in its pool.
CREATE FUNCTION north_star_internal.stock_require_receipt_returnable(t uuid,e uuid,c uuid,src uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x
    JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.inventory_cost_components v
      ON (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.movement_id,k.currency)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src)
      AND ((o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
             WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))
        OR (m.effect='shipment' AND m.reversal_of_movement_id IS NULL
          AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' ELSE m.effect END) COLLATE "C",
          m.source_record_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
          (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' ELSE x.effect END) COLLATE "C",
          x.source_record_id,x.source_line_id,x.effect COLLATE "C",x.movement_id)
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts back
            WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,m.movement_id)))))
    THEN RAISE EXCEPTION 'stockAccounting.receiptInUse'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_require_append(uuid,uuid,uuid,uuid),
  north_star_internal.stock_require_receipt_returnable(uuid,uuid,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.stock_books_receive(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; image jsonb:=a.reviewed;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=(a.reviewed->>'revision')::bigint+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; scale smallint; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  shipping boolean:=image->>'effect'='shipment'; counter_account uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF shipping THEN
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  ELSE counter_account:=b.clearing_account; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
      AND reversal_of_movement_id IS NOT NULL) THEN
    IF shipping THEN
      cur:=north_star_internal.stock_ship_relief(t,e,c,tx);
    ELSE
      SELECT min(v->>'currency'),count(DISTINCT v->>'currency') INTO cur,total FROM jsonb_each(costs) x(k,v);
      SELECT minor_unit INTO scale FROM platform.ledger_currencies WHERE currency_code=cur;
      IF total<>1 OR scale IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
      -- One rounding per document and cur, half up on magnitude; residual cents by largest remainder, then line.
      INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
        minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,movement_id,cur,scale,floor_minor+CASE WHEN rank<=residual THEN 1 ELSE 0 END,
        north_star_internal.stock_rational_of(q),north_star_internal.stock_rational_of(u),north_star_internal.stock_rational_of(q*u)
        FROM (SELECT *,row_number() OVER (ORDER BY exact-floor_minor DESC,source_line_id) AS rank,
            round(sum(exact) OVER ())-sum(floor_minor) OVER () AS residual
          FROM (SELECT m.movement_id,m.source_line_id,m.quantity_delta AS q,(costs->m.movement_id::text->>'unitCost')::numeric AS u,
              m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric AS exact,
              trunc(m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric) AS floor_minor
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) lines) ranked; END IF;
  ELSE
    -- A full mirror of exactly one booked transaction: every original movement, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original)) THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF source.disposition IS NULL OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF EXISTS (SELECT FROM (SELECT o.movement_id,o.quantity_delta,o.disposition,o.effect,o.item_id,o.location_id,o.base_unit_id,o.reversal_of_movement_id FROM platform.inventory_movement_facts o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT m.reversal_of_movement_id,m.quantity_delta,m.item_id,m.location_id,m.base_unit_id,m.effect,
            count(*) OVER (PARTITION BY m.reversal_of_movement_id) AS copies FROM platform.inventory_movement_facts m
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.reversal_of_movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta
          OR o.disposition<>'complete' OR o.reversal_of_movement_id IS NOT NULL OR m.copies<>1
          OR (o.effect,o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.effect,m.item_id,m.location_id,m.base_unit_id))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF NOT shipping THEN
      PERFORM north_star_internal.stock_require_receipt_returnable(t,e,c,original); END IF;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
      jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
      jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    -- No receipt reversal may leave an already relieved pool in deficit, or
    -- strand asset value after its last unit. A shipment mirror restores the
    -- stored cents and units. Neither operation re-prices earlier movements.
    IF NOT shipping AND EXISTS (
      SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,k.currency)=(t,e,c,cur)
        AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
      GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0
        OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    IF NOT shipping THEN
    -- X22 A8 (BILL-CLAIM amendment 3): the original entitlements FOR UPDATE, ascending, after the source
    -- entry and before closed-through, so a bill claiming them and this retirement serialize.
    PERFORM FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c)
      AND r.movement_id IN (SELECT m.reversal_of_movement_id FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      ORDER BY r.movement_id FOR UPDATE; END IF; END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (b.asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN shipping AND original IS NULL THEN 'stock.shipment'
           WHEN shipping THEN 'stock.shipmentMirror'
           WHEN original IS NULL THEN 'stock.receipt' ELSE 'stock.receiptMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids);
  -- A mirror retires every original entitlement now, booked or held, so no bill can claim reversed goods.
  IF source.transaction_id IS NOT NULL AND NOT shipping THEN
    INSERT INTO platform.stock_clearing_retirements(tenant_id,environment_id,company_id,movement_id,reversal_movement_id,
      transaction_id,currency_code,reversal_entry_id)
      SELECT t,e,c,r.movement_id,m.movement_id,tx,cur,entry FROM platform.inventory_movement_facts m
        JOIN platform.stock_clearing_entitlements r ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,m.reversal_of_movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) ORDER BY r.movement_id;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0
          AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.reversal_movement_id)=(t,e,c,m.movement_id)))
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_check_fresh(c uuid,effect text,grant_key uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF NOT (effect IS NOT DISTINCT FROM 'shipment' AND EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c))) THEN
      IF effect IS DISTINCT FROM 'transfer' AND effect IS DISTINCT FROM 'receipt' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect IN ('receipt','shipment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean;
  valued boolean; costs jsonb:='{}'; movement uuid; line_table text; stored jsonb; cost_columns jsonb; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT op INTO route FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
      AND op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      AND op#>>'{stockBinding,effect}'=image->>'effect' AND op#>>'{stockBinding,familyId}'=image->>'entity'
      AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
  IF route IS NULL OR NOT north_star_internal.stock_route_permitted(a.release_id,route,a.company_id) OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  effect:=route#>>'{stockBinding,effect}';
  PERFORM north_star_internal.stock_check_fresh(a.company_id,effect,g);
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,a.company_id)) INTO enrolled;
  valued:=enrolled AND effect IN ('receipt','shipment');
  -- Before any fact: an unknown cost or an unknown currency would produce a cost hold (X22 A12).
  IF valued AND effect='receipt' AND EXISTS (SELECT FROM jsonb_each(image->'lines') x(k,v) WHERE v->>'reversal' IS NULL AND (v->>'costStatus' IS DISTINCT FROM 'known'
      OR v->>'unitCost' IS NULL OR (v->>'unitCost')::numeric<0
      OR NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=v->>'currency')))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=route#>>'{stockBinding,familyId}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  IF valued AND effect='receipt' THEN
    SELECT v->>'physicalTableName' INTO line_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=image->>'lineEntity';
    cost_columns:=image->'costColumns';
    IF line_table IS NULL OR jsonb_typeof(cost_columns) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=image->'lines'->source_key;
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,
       row_image->>(cols->>'postingRole'),row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),
       (row_image->>(cols->>'quantityDelta'))::numeric,(row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,
       row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',
       line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,line->>'transactionLine',line->>'reversal')
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    movement:=(row_image->>'record_id')::uuid;
    IF valued AND effect='receipt' AND line->>'reversal' IS NULL THEN
      -- The attested cost is the stored line's cost now: a confirmation re-used after a failed post re-reads it.
      EXECUTE format('SELECT to_jsonb(l) FROM north_star_module.%I l WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
        AND archived_at IS NULL',line_table) INTO stored USING t,e,(line->>'record')::uuid;
      IF stored IS NULL OR (stored->>(cost_columns->>'status')=cost_columns->>'known') IS NOT TRUE
        OR (stored->>(cost_columns->>'unitCost'))::numeric IS DISTINCT FROM (line->>'unitCost')::numeric
        OR stored->>(cost_columns->>'currency') IS DISTINCT FROM line->>'currency'
        THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF;
      costs:=costs||jsonb_build_object(movement,jsonb_build_object('unitCost',line->>'unitCost','currency',line->>'currency')); END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,
      basis_digest,unvalued_quantity_delta)
    VALUES(t,e,a.company_id,movement,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,
      CASE WHEN effect<>'transfer' THEN effect WHEN (line->>'quantity')::numeric<0 THEN 'transferOut' ELSE 'transferIn' END,
      CASE WHEN valued THEN 'complete' ELSE 'quantityOnly' END,(line->>'item')::uuid,(line->>'location')::uuid,line->>'unit',(line->>'quantity')::numeric,
      (image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,
      CASE WHEN valued THEN encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex') END,
      CASE WHEN valued THEN '{"n":"0","d":"1"}'::jsonb END);
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF enrolled THEN
    IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,a.company_id)
      AND north_star_internal.ledger_business_day(a.company_id,(image->>'effectiveAt')::timestamptz)>=c.books_start)
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    IF valued THEN PERFORM north_star_internal.stock_books_receive(a,tx,costs); RETURN; END IF;
    IF effect<>'transfer' OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,a.company_id,tx)
      GROUP BY m.source_line_id,m.item_id,m.base_unit_id HAVING count(*)<>2 OR sum(m.quantity_delta)<>0
        OR count(DISTINCT m.location_id)<>2 OR count(m.reversal_of_movement_id)<>0)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.stock_accounting_obligations VALUES(t,e,a.company_id,tx);
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,a.company_id,tx,'neutralTransfer'); END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,m.movement_id,m.effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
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
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  shipment_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect='shipment' GROUP BY f.transaction_id,f.entry,f.code),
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
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.minor IS NULL
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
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
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN shipment_totals z ON z.transaction_id=f.transaction_id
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
    FROM codes cur ORDER BY cur.code; END $$;
