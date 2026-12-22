-- BUILDER-ISSUE-BOOKS-1. Valuation alone never opts a company into posting.
-- Setup designates each released issue/return independently. A release change
-- requires fresh setup. Existing legacy receipt and shipment grants are distinct.
CREATE TABLE platform.stock_document_routes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  release_id uuid NOT NULL, operation_id text NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,company_id,release_id,operation_id),
  FOREIGN KEY(tenant_id,environment_id,company_id) REFERENCES platform.stock_cost_of_sales_accounts
);
ALTER TABLE platform.stock_document_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_document_routes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_document_routes FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_document_routes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- Only the document completion routine writes these two columns. A deferred
-- physical movement must have its own fresh grant in this transaction.
ALTER TABLE platform.stock_accounting_obligations
  ADD COLUMN document_grant uuid UNIQUE REFERENCES platform.inventory_document_grants,
  ADD COLUMN document_xact xid8,
  ADD CHECK ((document_grant IS NULL)=(document_xact IS NULL));

CREATE FUNCTION north_star_internal.stock_enable_document_books(c uuid,op text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
    WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
      WHERE v->>'operationId'=op AND v#>>'{block,costing}'='movingAverage'
        AND v#>>'{block,effect}' IN ('issue','return'))
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  INSERT INTO platform.stock_document_routes VALUES(t,e,c,r,op) ON CONFLICT DO NOTHING; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_enable_document_books(uuid,text)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- Before any document movement. A legacy approval cannot be substituted for
-- the document's own review. The posting transaction rechecks after locking.
CREATE FUNCTION north_star_internal.stock_check_document(c uuid,g uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c)) AND NOT EXISTS (
    SELECT FROM platform.inventory_document_grants a JOIN platform.stock_document_routes r
      USING (tenant_id,environment_id,company_id,release_id,operation_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND a.consumed_at IS NULL AND a.reviewed @> '{"stockJournal":true}'
      AND a.reviewed ? 'costDigest'
      AND north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NOT NULL)
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_check_document(uuid,uuid) FROM PUBLIC,north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_check_document(uuid,uuid) TO north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment') AND EXISTS (
         SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
           ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
         WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
           AND m.movement_id=ANY(o.movement_ids)))) END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('stockJournal',enrolled,'facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid,e uuid,c uuid,tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; pools jsonb; cur text; minor_digits smallint;
  document boolean; valid boolean; expected bigint; written bigint; denom numeric; shared_d numeric:=1; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  document:=EXISTS (SELECT FROM platform.inventory_movement_facts
    WHERE (tenant_id,environment_id,company_id,transaction_id,effect)=(t,e,c,tx,'issue'));
  -- Include every affected item's history across locations. A neutral transfer cannot fund
  -- relief. Any missing evidence, unbooked dependency or mixed currency refuses the document.
  WITH demand AS (
    SELECT item_id,min(base_unit_id) AS unit,-sum(quantity_delta) AS needed,count(*) AS lines,
      count(DISTINCT base_unit_id)=1 AND bool_and(effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END AND disposition='complete'
        AND quantity_delta<0 AND reversal_of_movement_id IS NULL) AS fresh
    FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
    GROUP BY item_id
  ), history AS (
    SELECT m.item_id,m.movement_id,m.quantity_delta,k.currency,k.minor_scale,k.minor_delta,
      m.effect IN ('transferIn','transferOut') AS transfer,
      m.base_unit_id=d.unit AND CASE WHEN m.effect IN ('transferIn','transferOut')
        THEN m.disposition='quantityOnly' AND o.disposition='neutralTransfer' AND k.movement_id IS NULL
        ELSE m.effect IN ('receipt','shipment','issue','return') AND m.disposition='complete'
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
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)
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
  ), calculated(movement_id,minor_delta,covered_quantity_delta,unit_cost,value_delta) AS (
    SELECT movement_id,-base_minor-CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(quantity_delta),
      jsonb_build_object('n',div(unit_n,unit_g)::text,'d',div(value_d,unit_g)::text),
      jsonb_build_object('n',div(value_n,value_g)::text,'d',div(value_d,value_g)::text)
    FROM ranked WHERE eligible OR rank>residual
  ), inserted AS (
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,minor_digits,minor_delta,covered_quantity_delta,unit_cost,value_delta
      FROM calculated WHERE NOT document RETURNING movement_id
  )
  -- Documents already froze the reviewed components. Compare every line to
  -- the same funded allocation used by shipments, without overwriting it.
  SELECT CASE WHEN document THEN (SELECT count(*) FROM calculated v JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,v.movement_id,cur)
      AND (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta)=
          (minor_digits,v.minor_delta,v.covered_quantity_delta,v.unit_cost,v.value_delta))
    ELSE (SELECT count(*) FROM inserted) END INTO written;
  IF written<>expected THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  RETURN cur; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; expense uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- The general ledger allows inactive accounts on mirrors. A held
  -- document return must still wait for both stock accounts to be active.
  IF reason='stock.release' AND original IS NOT NULL AND EXISTS (
      SELECT FROM platform.stock_accounting_obligations WHERE
        (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND document_grant IS NOT NULL) THEN
    PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
    SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND account_id IN (b.asset_account,expense) ORDER BY account_id FOR SHARE;
    IF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND active AND account_id IN (b.asset_account,expense))<>2 THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND effect IN ('shipment','issue')) THEN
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

CREATE OR REPLACE FUNCTION north_star_internal.stock_require_append(t uuid,e uuid,c uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- A held inflow or reversal may have acquired a journal on a later
  -- business day. Neither relief nor a mirror can book ahead of that entry.
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts prior
      USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=(t,e,c,prior.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (x.effect IN ('shipment','issue') OR x.reversal_of_movement_id IS NOT NULL)
      AND north_star_internal.ledger_business_day(c,rel.accounting_instant)>north_star_internal.ledger_business_day(c,x.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.beforeFunding'; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_require_receipt_returnable(t uuid,e uuid,c uuid,src uuid) RETURNS void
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
        OR (m.effect IN ('shipment','issue') AND m.reversal_of_movement_id IS NULL
          AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
          (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id)
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts back
            WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,m.movement_id)))))
    THEN RAISE EXCEPTION 'stockAccounting.receiptInUse'; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,m.movement_id,CASE WHEN m.effect IN ('issue','return') THEN 'shipment' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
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

-- The existing document approval has already verified every physical movement,
-- the reviewed line set and the cost digest. The accounting decision is made in
-- this same transaction and independently checks the amount against funding.
CREATE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  counter_account uuid; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
    WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (b.asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (b.asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids); END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_book_document(platform.inventory_document_grants)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid,inv uuid,tx uuid,facts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET book_plan=facts#>>'{0,cost_plan}', consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE (x->>'basis_digest') IS DISTINCT FROM (a.reviewed->>'costDigest'))
    OR NOT north_star_internal.inventory_reviewed_movements(a,tx,facts) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL;
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb);
  PERFORM north_star_internal.stock_book_document(a); END $$;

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
    AND NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND m.effect IN ('issue','return') AND m.disposition='complete'
        AND b.document_grant=a.grant_id AND b.document_xact=pg_current_xact_id()
        AND a.consumed_at IS NOT NULL AND a.operation_id=m.operation_id
        AND o.disposition IN ('posted','held','zeroValue') AND m.movement_id=ANY(o.movement_ids)
        AND ent ? 'factStorage' AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=
          coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id) = (
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND north_star_internal.inventory_cost_matches(a,m)
        AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
          (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;
