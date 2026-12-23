-- SUPPLIER-CREDIT-1 (BILL-CLAIM 4.5): goods go back to the supplier, in a
-- company that keeps stock in the books.
--
-- 1. Goods not yet billed: the return uses up part of what its receipt still has
--    open, exactly as a bill does. It is stored in the same append-only history
--    (0174) under a reason of its own, so the one locked read of what is open
--    (0176), a bill's review and its commit check (0181) and the reversal guard
--    (0175) already count it. What stays is quantity x unit cost, rounded once,
--    and the return takes the other cents: the bill for the rest always fits.
--    Goods already billed: nothing is open any more. The return leaves a debit on
--    the clearing account, which only the supplier's credit clears, or the goods
--    coming back in (stock_return_credits_due). That bill can no longer be voided.
-- 2. The goods leave at their receipt's own cents, never the average and never a
--    stated cost. COST_LAYER_PART_CONSUMED does not apply: no earlier issue is
--    priced again, and what stays may be neither below nothing nor a value on no
--    goods.
-- 3. One journal: debit the clearing account the receipt was booked on, credit
--    the stock account. A return is never held: in closed books it is refused.
-- No role, permission, table grant or EXECUTE grant for a runtime role.

DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.bill_clearing_claims'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%openItem.issue%';
  EXECUTE format('ALTER TABLE platform.bill_clearing_claims DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.bill_clearing_claims ADD CONSTRAINT bill_clearing_claims_reason_code_check
  CHECK (reason_code IN ('openItem.issue','openItem.void','stock.return'));

-- The stock writer issues a return's journal (stock_books_claims). Its settlement
-- header never admits a second one.
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.bill_clearing_claims WHERE reason_code<>'stock.return';
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

-- One line of billed goods that went back: what the supplier owes a credit for.
CREATE TABLE platform.stock_return_credits_due (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  movement_id uuid NOT NULL, transaction_id uuid NOT NULL, claim_id uuid NOT NULL,
  receipt_movement_id uuid NOT NULL, bill_claim_id uuid NOT NULL,
  source_line_entity_id text NOT NULL, source_line_id uuid NOT NULL,
  clearing_account_id uuid NOT NULL, currency_code text NOT NULL,
  quantity numeric NOT NULL CHECK (quantity>0 AND quantity<1e20 AND quantity=trunc(quantity,18)),
  amount_minor bigint NOT NULL CHECK (amount_minor>=0),
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts,
  FOREIGN KEY (tenant_id,environment_id,company_id,claim_id) REFERENCES platform.bill_clearing_claims,
  FOREIGN KEY (tenant_id,environment_id,company_id,bill_claim_id) REFERENCES platform.bill_clearing_claims,
  FOREIGN KEY (tenant_id,environment_id,company_id,receipt_movement_id) REFERENCES platform.stock_clearing_entitlements
);
CREATE INDEX stock_credit_due_by_receipt ON platform.stock_return_credits_due (tenant_id,environment_id,company_id,receipt_movement_id);
ALTER TABLE platform.stock_return_credits_due ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_return_credits_due FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_return_credits_due FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_return_credits_due
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- What takes something off a credit that is due: the supplier's credit note, its
-- void, or goods that come in again. Each is confirmed once and only added to.
CREATE TABLE platform.supplier_credit_claims (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  claim_id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_id text NOT NULL CHECK (entity_id<>''), record_id uuid NOT NULL,
  reason_code text NOT NULL CHECK (reason_code IN ('credit.issue','credit.void','stock.takeBack')),
  grant_id uuid NOT NULL UNIQUE, release_id uuid NOT NULL, original_entry_id uuid,
  claimed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  inputs_digest text NOT NULL CHECK (inputs_digest ~ '^[0-9a-f]{64}$'),
  CHECK ((reason_code='credit.void') = (original_entry_id IS NOT NULL)),
  PRIMARY KEY (tenant_id,environment_id,company_id,claim_id),
  UNIQUE (tenant_id,environment_id,company_id,entity_id,record_id,reason_code),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
CREATE TABLE platform.stock_return_credit_uses (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  use_id uuid NOT NULL DEFAULT gen_random_uuid(), claim_id uuid NOT NULL,
  movement_id uuid NOT NULL, line_id uuid NOT NULL, kind text NOT NULL CHECK (kind IN ('credit','takeBack')),
  currency_code text NOT NULL, quantity numeric NOT NULL CHECK (quantity<>0 AND abs(quantity)<1e20 AND quantity=trunc(quantity,18)),
  clearing_minor bigint NOT NULL, credited_minor bigint NOT NULL, difference_minor bigint NOT NULL,
  reversal_of uuid,
  PRIMARY KEY (tenant_id,environment_id,company_id,use_id),
  UNIQUE (tenant_id,environment_id,company_id,claim_id,line_id),
  UNIQUE (tenant_id,environment_id,company_id,reversal_of),
  FOREIGN KEY (tenant_id,environment_id,company_id,claim_id) REFERENCES platform.supplier_credit_claims,
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.stock_return_credits_due,
  FOREIGN KEY (tenant_id,environment_id,company_id,reversal_of) REFERENCES platform.stock_return_credit_uses,
  CHECK (CASE kind WHEN 'credit' THEN clearing_minor=credited_minor::numeric+difference_minor
    ELSE credited_minor=0 AND difference_minor=0 AND reversal_of IS NULL END),
  CHECK ((reversal_of IS NULL AND quantity>0 AND clearing_minor>=0 AND credited_minor>=0)
      OR (reversal_of IS NOT NULL AND quantity<0 AND clearing_minor<=0 AND credited_minor<=0))
);
CREATE INDEX stock_credit_use_by_return ON platform.stock_return_credit_uses (tenant_id,environment_id,company_id,movement_id);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['supplier_credit_claims','stock_return_credit_uses'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

-- The cents that stay on units still to be billed are quantity x unit cost,
-- rounded once; what goes takes the others, and all of them with the last unit.
CREATE FUNCTION north_star_internal.stock_unbilled_part(open_units numeric,open_minor numeric,unit_minor_n numeric,unit_minor_d numeric,this numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN this<=0 OR this>open_units THEN NULL WHEN this=open_units THEN open_minor
    ELSE greatest(open_minor-div(2*(open_units-this)*unit_minor_n+unit_minor_d,2*unit_minor_d),0) END
$$;
-- The cents due for all units gone, this many included, less the cents that are
-- gone; the last units take what is left. Also right when one in between was undone.
CREATE FUNCTION north_star_internal.stock_live_part(units numeric,minor numeric,gone_units numeric,gone_minor numeric,this numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN this<=0 OR gone_units<0 OR gone_units+this>units THEN NULL WHEN gone_units+this=units THEN minor-gone_minor
    ELSE least(greatest(div(2*minor*(gone_units+this)+units,2*units)-gone_minor,0),minor-gone_minor) END
$$;

-- What of one received movement may still go back, and at which cents. Read it
-- after the receipt's clearing row is locked; without books, after its own row is.
CREATE FUNCTION north_star_internal.stock_receipt_position(t uuid,e uuid,c uuid,receipt uuid,own uuid DEFAULT NULL)
RETURNS TABLE(booked boolean,billed boolean,bill_claim uuid,units numeric,minor numeric,gone_units numeric,gone_minor numeric,
  unit_minor_n numeric,unit_minor_d numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH src AS (SELECT m.quantity_delta AS units,coalesce(k.minor_delta,0) AS minor,
      (k.unit_cost->>'n')::numeric*power(10::numeric,k.minor_scale) AS n,(k.unit_cost->>'d')::numeric AS d,r.movement_id IS NOT NULL AS booked
    FROM platform.inventory_movement_facts m
    LEFT JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_clearing_entitlements r USING(tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,receipt)
  ), live AS (SELECT h.reason_code,s.claim_id,s.quantity,s.clearing_minor FROM platform.bill_clearing_settlements s
      JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,receipt) AND s.reversal_of IS NULL
      AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
        WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,c,s.settlement_id))
  ), bill AS (SELECT min(claim_id::text)::uuid AS claim,sum(quantity) AS units,sum(clearing_minor) AS minor FROM live WHERE reason_code='openItem.issue'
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
    CASE WHEN bill.units IS NOT NULL THEN bill.units ELSE src.units END,CASE WHEN bill.units IS NOT NULL THEN bill.minor ELSE src.minor END,
    CASE WHEN bill.units IS NOT NULL THEN due.units WHEN src.booked THEN sent.units ELSE plain.units END,
    CASE WHEN bill.units IS NOT NULL THEN due.minor WHEN src.booked THEN sent.minor ELSE plain.minor END,src.n,src.d
  FROM src,bill,sent,due,plain
$$;

-- A bill whose goods went back stays: voiding it would open the whole receipt
-- for billing again, goods included that are no longer here. Goods that all came
-- in again no longer hold it.
CREATE FUNCTION north_star_internal.bill_goods_returned() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.stock_return_credits_due d
      ON (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id,d.bill_claim_id)=
         (s.tenant_id,s.environment_id,s.company_id,s.movement_id,s.claim_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.settlement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of)
        AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id,u.kind)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id,'takeBack')),0))
    THEN RAISE EXCEPTION 'billClaim.goodsReturned'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER bill_goods_returned BEFORE INSERT ON platform.bill_clearing_settlements
  FOR EACH ROW WHEN (NEW.reversal_of IS NOT NULL) EXECUTE FUNCTION north_star_internal.bill_goods_returned();

-- Every movement that went back out of a receipt, or came in again from a
-- return, with its cents and the clearing account they are on.
CREATE FUNCTION north_star_internal.stock_sent_back(c uuid) RETURNS TABLE(movement_id uuid,receipt_movement uuid,
  transaction_id uuid,claim_id uuid,quantity numeric,clearing_minor bigint,account_id uuid,kind text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.movement_id,d.receipt_movement_id,d.transaction_id,d.claim_id,d.quantity,d.amount_minor,d.clearing_account_id,'due'
    FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
  UNION ALL
  SELECT m.movement_id,d.movement_id,m.transaction_id,u.claim_id,-u.quantity,-u.clearing_minor,d.clearing_account_id,'takeBack'
    FROM platform.stock_return_credit_uses u JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.supplier_credit_claims h ON (h.tenant_id,h.environment_id,h.company_id,h.claim_id)=(u.tenant_id,u.environment_id,u.company_id,u.claim_id)
    JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.source_entity_id,m.source_record_id,m.reversal_of_movement_id)=
         (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,u.movement_id)
    WHERE (u.tenant_id,u.environment_id,u.company_id,u.kind)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,'takeBack')
  UNION ALL
  SELECT m.movement_id,s.movement_id,m.transaction_id,s.claim_id,s.quantity,s.clearing_minor,r.clearing_account_id,'open'
    FROM platform.bill_clearing_claims h
    JOIN platform.bill_clearing_settlements s USING(tenant_id,environment_id,company_id,claim_id)
    JOIN platform.stock_clearing_entitlements r USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.source_entity_id,m.source_record_id,m.source_line_id,m.reversal_of_movement_id)=
         (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,s.bill_line_id,s.movement_id)
    WHERE (h.tenant_id,h.environment_id,h.company_id,h.reason_code)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,'stock.return')
$$;

-- A return's own commit check. The bill's (0174) needs a bill's posting.
DROP TRIGGER bill_claim_posted ON platform.bill_clearing_claims;
CREATE CONSTRAINT TRIGGER bill_claim_posted AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code<>'stock.return')
  EXECUTE FUNCTION north_star_internal.bill_claim_posted();
CREATE FUNCTION north_star_internal.stock_return_settled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.company_id; o platform.stock_accounting_outcomes; BEGIN
  SELECT DISTINCT x.* INTO o FROM platform.inventory_movement_facts m
    JOIN platform.stock_accounting_outcomes x USING(tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_entity_id,m.source_record_id)=(t,e,c,NEW.entity_id,NEW.record_id);
  IF NEW.claimed_xact<>pg_current_xact_id() OR o.transaction_id IS NULL OR o.disposition NOT IN ('posted','zeroValue')
    OR (o.disposition='posted') IS DISTINCT FROM EXISTS (SELECT FROM platform.stock_books_claims b JOIN platform.ledger_entries x
      ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.inputs_digest)=(t,e,c,o.entry_id,b.inputs_digest)
      WHERE (b.tenant_id,b.environment_id,b.company_id,b.transaction_id,b.claimed_xact,b.inputs_digest)=
        (t,e,c,o.transaction_id,NEW.claimed_xact,NEW.inputs_digest))
    -- One settlement, or one credit due, for each movement with a booked receipt.
    OR EXISTS (SELECT FROM (SELECT m.source_line_id AS line,m.reversal_of_movement_id AS receipt,-m.quantity_delta AS q,-k.minor_delta AS cents
          FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
          JOIN platform.stock_clearing_entitlements r
            ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id,r.currency_code)=(t,e,c,m.reversal_of_movement_id,k.currency)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,o.transaction_id)) f
        FULL JOIN (SELECT s.bill_line_id AS line,s.movement_id AS receipt,s.quantity AS q,s.clearing_minor::numeric AS cents
          FROM platform.bill_clearing_settlements s WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,c,NEW.claim_id)
          UNION ALL SELECT d.source_line_id,d.receipt_movement_id,d.quantity,d.amount_minor::numeric
          FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id,d.claim_id)=(t,e,c,NEW.claim_id)) s
          USING(line,receipt,q,cents) WHERE f.line IS NULL OR s.line IS NULL)
  THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_return_settled AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code='stock.return')
  EXECUTE FUNCTION north_star_internal.stock_return_settled();

-- Value and book goods sent back, or taken in again out of a return. The facts
-- are already stored; each names the movement it undoes. One formula gives the
-- cents; a plan the person confirmed must hold exactly those. Lock order: the
-- document and its original (their writers), order rows as a bill locks them,
-- the receipts' clearing rows ascending (0176), then closed-through.
-- `billed_seen`: the receipt movements the review showed as billed. NULL is a
-- route that has no supplier's credit, where billed goods are refused.
CREATE FUNCTION north_star_internal.stock_books_send_back(r uuid,c uuid,tx uuid,g uuid,instant timestamptz,revision bigint,billed_seen uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; books platform.ledger_companies; enrolled boolean; taking boolean; cur text; receipts uuid[];
  plan jsonb; legs jsonb; prov jsonb; total bigint; ids uuid[]; entry uuid; digest text; claim uuid; BEGIN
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
  IF NOT taking AND EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k
      USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND k.currency=cur
      AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
    GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0
      OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))
    THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF;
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

-- The cost of each line: the original line's exact share, with the planned cents.
CREATE FUNCTION north_star_internal.stock_back_components(t uuid,e uuid,c uuid,tx uuid,plan jsonb)
RETURNS TABLE(movement_id uuid,currency text,minor_scale smallint,minor_delta numeric,covered_quantity_delta jsonb,unit_cost jsonb,value_delta jsonb)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.movement_id,k.currency,k.minor_scale,(plan#>>ARRAY[m.movement_id::text,'minor'])::numeric,
      north_star_internal.stock_rational_of(m.quantity_delta),k.unit_cost,
      (SELECT jsonb_build_object('n',(CASE WHEN m.quantity_delta<0 THEN -1 ELSE 1 END*abs((v->>'n')::numeric))::text,'d',v->'d')
        FROM north_star_internal.stock_rational_part(k.value_delta,abs(m.quantity_delta),abs(o.quantity_delta)) v)
    FROM platform.inventory_movement_facts m
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,o.movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
$$;

-- Goods taken in again: at commit, one use for each movement, at its own cents.
CREATE FUNCTION north_star_internal.stock_take_back_settled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.company_id; BEGIN
  IF NEW.claimed_xact<>pg_current_xact_id() OR EXISTS (
    SELECT FROM (SELECT m.reversal_of_movement_id AS due,m.quantity_delta AS q,k.minor_delta AS cents FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_entity_id,m.source_record_id)=(t,e,c,NEW.entity_id,NEW.record_id)
          AND o.disposition IN ('posted','zeroValue')) f
      FULL JOIN (SELECT u.movement_id AS due,u.quantity AS q,u.clearing_minor::numeric AS cents FROM platform.stock_return_credit_uses u
        WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id)) u USING(due,q,cents)
      WHERE f.due IS NULL OR u.due IS NULL)
  THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_take_back_settled AFTER INSERT ON platform.supplier_credit_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code='stock.takeBack')
  EXECUTE FUNCTION north_star_internal.stock_take_back_settled();

-- No credit is ever used past what is due: at commit, whoever wrote it.
CREATE FUNCTION north_star_internal.stock_credit_within_due() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.stock_return_credits_due; units numeric; cents numeric; BEGIN
  SELECT * INTO STRICT d FROM platform.stock_return_credits_due x WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=
    (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.movement_id);
  SELECT sum(u.quantity),sum(u.clearing_minor) INTO units,cents FROM platform.stock_return_credit_uses u
    WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.movement_id);
  IF units NOT BETWEEN 0 AND d.quantity OR cents NOT BETWEEN 0 AND d.amount_minor OR (units=d.quantity AND cents<>d.amount_minor)
    OR (units=0 AND cents<>0) OR NEW.currency_code<>d.currency_code THEN RAISE EXCEPTION 'supplierCredit.exceedsDue'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_credit_within_due AFTER INSERT ON platform.stock_return_credit_uses
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_credit_within_due();

-- The receipt route decides which of the two a confirmed document is. The mark
-- is written by the attesting server from the document's own kind.
ALTER FUNCTION north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb) RENAME TO stock_books_receive_whole;
CREATE FUNCTION north_star_internal.stock_books_receive(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF a.reviewed->'sendBack' IS DISTINCT FROM 'true'::jsonb THEN
    PERFORM north_star_internal.stock_books_receive_whole(a,tx,costs); RETURN; END IF;
  PERFORM north_star_internal.stock_books_send_back(a.release_id,a.company_id,tx,a.grant_id,
    (a.reviewed->>'effectiveAt')::timestamptz,(a.reviewed->>'revision')::bigint+1,NULL); END $$;

-- 0104 whole. A return has a right of its own and is posted by the family that
-- posted its receipt, so its evidence names that family's action.
CREATE OR REPLACE FUNCTION north_star_internal.stock_legacy_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.inventory_legacy_grants a JOIN platform.semantic_operation_receipts s
      USING (tenant_id,environment_id,principal_id,release_id) JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
    WHERE (a.grant_id,s.invocation_id,s.action_id,s.mutation_result->>'transactionId')=
      (NEW.grant_id,NEW.invocation_id,CASE WHEN a.reviewed->'sendBack'='true'::jsonb THEN (
        SELECT DISTINCT p.action_id FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
            ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
          JOIN platform.inventory_legacy_posts p ON (p.tenant_id,p.environment_id,p.company_id,p.transaction_id)=
            (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        ELSE NEW.action_id END,NEW.transaction_id::text)
      AND EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE
        (d.tenant_id,d.environment_id,d.invocation_id,d.record_id,d.revision)=(a.tenant_id,a.environment_id,s.invocation_id,
          a.reviewed->>'record',(a.reviewed->>'revision')::bigint+1))
      AND i.action_id=s.action_id AND i.outcome='SUCCEEDED' AND i.channel=a.channel AND i.execution_principal_id=a.principal_id AND a.human_id=
        coalesce(i.approving_human_id,CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
      AND (SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE
        (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        =(SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;

-- Reconciliation of clearing (0180): the return's debit is explained once, by
-- its own settlements, as a bill's is.
ALTER FUNCTION north_star_internal.bill_clearing_line_links(uuid) RENAME TO bill_clearing_line_links_v2;
CREATE FUNCTION north_star_internal.bill_clearing_line_links(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,entry_id uuid,line_number integer,
  entry_kind text,credit_minor bigint,links text[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH explained AS MATERIALIZED (
    SELECT o.entry_id,s.account_id,o.currency_code,-sum(s.clearing_minor) AS credit_minor,'returned' AS link
    FROM north_star_internal.stock_sent_back(company) s
    JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,s.transaction_id)
    WHERE o.entry_id IS NOT NULL GROUP BY 1,2,3
    UNION ALL
    SELECT d.entry_id,due.clearing_account_id,d.currency_code,sum(u.clearing_minor),'credited'
    FROM platform.supplier_credit_claims h JOIN platform.stock_return_credit_uses u USING(tenant_id,environment_id,company_id,claim_id)
    JOIN platform.stock_return_credits_due due USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.open_item_post_dispositions d ON (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.grant_id)=
      (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.grant_id)
    WHERE (h.tenant_id,h.environment_id,h.company_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)
      AND h.reason_code IN ('credit.issue','credit.void') AND d.entry_id IS NOT NULL GROUP BY 1,2,3
  ), k AS MATERIALIZED (SELECT * FROM north_star_internal.bill_clearing_line_links_v2(company))
  SELECT k.account_id,k.currency_code,k.entry_id,k.line_number,k.entry_kind,k.credit_minor,
    coalesce((SELECT array_remove(k.links,'netted')||f.link FROM explained f WHERE (f.entry_id,f.account_id,f.currency_code)=(k.entry_id,k.account_id,k.currency_code)
        AND f.credit_minor=(SELECT sum(o.credit_minor) FROM k o
          WHERE (o.entry_id,o.account_id,o.currency_code)=(k.entry_id,k.account_id,k.currency_code))),k.links)
  FROM k
$$;

-- 0180 whole, plus the journal of a return.
CREATE OR REPLACE FUNCTION north_star_internal.bill_clearing_unmatched(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,problem text,entry_id uuid,line_number integer,
  movement_id uuid,settlement_id uuid,amount_minor bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS MATERIALIZED (
    SELECT north_star_internal.trusted_tenant_id() AS t,
      north_star_internal.trusted_environment_id() AS e,company AS c
  ), links AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_line_links(company)
  ), rights AS (
    SELECT r.* FROM platform.stock_clearing_entitlements r,scope
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), booked AS (
    SELECT x.movement_id,coalesce(x.reversal_entry_id,rel.entry_id) AS booked_entry
    FROM platform.stock_clearing_retirements x
    LEFT JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=
         (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)
    CROSS JOIN scope WHERE (x.tenant_id,x.environment_id,x.company_id)=(scope.t,scope.e,scope.c)
  ), settled AS (
    SELECT s.*,r.clearing_account_id,coalesce(d.entry_id,back.entry_id) AS bill_entry
    FROM platform.bill_clearing_settlements s
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
    LEFT JOIN platform.open_item_post_dispositions d
      ON (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
         (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.reason_code,h.grant_id)
    -- SUPPLIER-CREDIT-1: a return's settlement is posted by its stock journal.
    LEFT JOIN (north_star_internal.stock_sent_back(company) sent JOIN platform.stock_accounting_outcomes o
        ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,sent.transaction_id)) back
      ON (back.claim_id,back.receipt_movement,back.kind)=(s.claim_id,s.movement_id,'open')
    WHERE NOT (h.reason_code='stock.return' AND s.clearing_minor=0)
  )
  SELECT k.account_id,k.currency_code,
    CASE WHEN cardinality(k.links)=0 THEN 'unexplainedLine' ELSE 'duplicateLink' END,
    k.entry_id,k.line_number,NULL::uuid,NULL::uuid,k.credit_minor
  FROM links k WHERE cardinality(k.links)<>1
  UNION ALL
  SELECT r.clearing_account_id,r.currency_code,'missingReceiptLine',r.original_entry_id,
    r.original_line_number,r.movement_id,NULL,r.amount_minor
  FROM rights r WHERE NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.line_number)=(r.original_entry_id,r.original_line_number) AND 'receipt'=ANY(k.links))
  UNION ALL
  SELECT r.clearing_account_id,r.currency_code,'missingReversalLine',b.booked_entry,
    r.original_line_number,r.movement_id,NULL,-r.amount_minor
  FROM booked b JOIN rights r USING(movement_id)
  WHERE b.booked_entry IS NOT NULL AND NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.line_number)=(b.booked_entry,r.original_line_number) AND 'reversal'=ANY(k.links))
  UNION ALL
  SELECT s.clearing_account_id,s.currency_code,
    CASE WHEN s.bill_entry IS NULL THEN 'unpostedSettlement' ELSE 'billMismatch' END,
    s.bill_entry,NULL,s.movement_id,s.settlement_id,-s.clearing_minor
  FROM settled s WHERE s.bill_entry IS NULL OR NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.account_id,k.currency_code)=(s.bill_entry,s.clearing_account_id,s.currency_code)
      AND k.links && ARRAY['bill','returned'])
$$;

-- 0180 whole, plus the second figure: the account holds what is still to be
-- billed less the credits suppliers still owe.
DROP FUNCTION north_star_internal.bill_clearing_reconcile(uuid);
CREATE FUNCTION north_star_internal.bill_clearing_reconcile(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,ledger_minor bigint,opening_minor bigint,
  receipt_minor bigint,reversal_minor bigint,billed_minor bigint,netted_minor bigint,
  unexplained_minor bigint,entitlement_minor bigint,retired_minor bigint,held_minor bigint,
  settled_minor bigint,unbilled_minor bigint,expected_minor bigint,difference bigint,
  unmatched_count bigint,first_unmatched text,credit_expected_minor bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS MATERIALIZED (
    SELECT north_star_internal.trusted_tenant_id() AS t,
      north_star_internal.trusted_environment_id() AS e,company AS c
  ), designated AS (
    SELECT b.clearing_account AS account_id FROM platform.stock_accounting_companies b,scope
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(scope.t,scope.e,scope.c)
    UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r,scope
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), links AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_line_links(company)
  ), problems AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_unmatched(company)
  ), rights AS (
    SELECT r.* FROM platform.stock_clearing_entitlements r,scope
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), books AS (
    SELECT k.account_id,k.currency_code,sum(k.credit_minor) AS ledger,
      sum(k.credit_minor) FILTER (WHERE k.entry_kind='opening') AS opening,
      sum(k.credit_minor) FILTER (WHERE k.links='{receipt}') AS receipt,
      sum(k.credit_minor) FILTER (WHERE k.links='{reversal}') AS reversal,
      sum(k.credit_minor) FILTER (WHERE k.links='{bill}') AS billed,
      sum(k.credit_minor) FILTER (WHERE k.links='{netted}') AS netted,
      sum(k.credit_minor) FILTER (WHERE cardinality(k.links)<>1) AS unexplained
    FROM links k GROUP BY k.account_id,k.currency_code
  ), entitled AS (
    SELECT r.clearing_account_id AS account_id,r.currency_code,sum(r.amount_minor) AS minor
    FROM rights r GROUP BY 1,2
  ), retired AS (
    SELECT r.clearing_account_id AS account_id,r.currency_code,
      sum(r.amount_minor) FILTER (WHERE coalesce(x.reversal_entry_id,rel.entry_id) IS NOT NULL) AS booked,
      sum(r.amount_minor) FILTER (WHERE coalesce(x.reversal_entry_id,rel.entry_id) IS NULL) AS held
    FROM platform.stock_clearing_retirements x
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=
         (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)
    GROUP BY 1,2
  ), settled AS (
    -- Voids carry negated rows, so the plain sum nets them. Account and
    -- currency come from the entitlement, never today's company mapping.
    SELECT r.clearing_account_id AS account_id,r.currency_code,sum(s.clearing_minor) AS minor
    FROM platform.bill_clearing_settlements s
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    GROUP BY 1,2
  ), waiting AS (
    -- Billed goods that went back, less what was credited or came in again.
    SELECT d.clearing_account_id AS account_id,d.currency_code,sum(d.amount_minor-coalesce(u.minor,0)) AS minor
    FROM platform.stock_return_credits_due d CROSS JOIN scope LEFT JOIN LATERAL (
      SELECT sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)) u ON true
    WHERE (d.tenant_id,d.environment_id,d.company_id)=(scope.t,scope.e,scope.c) GROUP BY 1,2
  ), wrong AS (
    SELECT p.account_id,p.currency_code,count(*) AS n,
      min(p.problem||':'||coalesce(p.settlement_id,p.movement_id,p.entry_id)::text) AS first
    FROM problems p GROUP BY 1,2
  ), rows AS (
    SELECT a.account_id,c.currency_code FROM designated a
    LEFT JOIN (SELECT k.account_id,k.currency_code FROM links k
      UNION SELECT r.clearing_account_id,r.currency_code FROM rights r) c USING(account_id)
  ), totals AS (
    SELECT w.account_id,w.currency_code,coalesce(b.ledger,0) AS ledger,coalesce(b.opening,0) AS opening,
      coalesce(b.receipt,0) AS receipt,coalesce(b.reversal,0) AS reversal,coalesce(b.billed,0) AS billed,
      coalesce(b.netted,0) AS netted,coalesce(b.unexplained,0) AS unexplained,
      coalesce(n.minor,0) AS entitlement,coalesce(x.booked,0) AS booked,coalesce(x.held,0) AS held,
      coalesce(s.minor,0) AS settled,coalesce(v.minor,0) AS waiting,coalesce(p.n,0) AS problems,p.first
    FROM rows w
    LEFT JOIN books b ON (b.account_id,b.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN entitled n ON (n.account_id,n.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN retired x ON (x.account_id,x.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN settled s ON (s.account_id,s.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN waiting v ON (v.account_id,v.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN wrong p ON (p.account_id,p.currency_code)=(w.account_id,w.currency_code)
  )
  SELECT account_id,currency_code,ledger::bigint,opening::bigint,receipt::bigint,reversal::bigint,
    billed::bigint,netted::bigint,unexplained::bigint,entitlement::bigint,booked::bigint,held::bigint,
    settled::bigint,(entitlement-booked-held-settled)::bigint,(entitlement-booked-settled-waiting)::bigint,
    (ledger-(entitlement-booked-settled-waiting))::bigint,problems::bigint,first,waiting::bigint
  FROM totals ORDER BY account_id,currency_code NULLS FIRST
$$;

-- 0231 whole, plus goods sent back: their own lines, at their receipt's cents.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
    FROM facts f WHERE f.effect='shipment' OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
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
    GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),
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
    FROM codes cur ORDER BY cur.code; END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_sent_back(uuid),north_star_internal.stock_return_settled(),
  north_star_internal.bill_goods_returned(),north_star_internal.stock_books_send_back(uuid,uuid,uuid,uuid,timestamptz,bigint,uuid[]),
  north_star_internal.stock_unbilled_part(numeric,numeric,numeric,numeric,numeric),north_star_internal.stock_live_part(numeric,numeric,numeric,numeric,numeric),
  north_star_internal.stock_receipt_position(uuid,uuid,uuid,uuid,uuid),north_star_internal.stock_back_components(uuid,uuid,uuid,uuid,jsonb),
  north_star_internal.stock_take_back_settled(),north_star_internal.stock_credit_within_due(),
  north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb),
  north_star_internal.bill_clearing_line_links(uuid),north_star_internal.bill_clearing_reconcile(uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
