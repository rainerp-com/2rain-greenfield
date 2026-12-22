-- SUPPLIER-CREDIT-1 (BILL-CLAIM 4.5): goods go back to the supplier, in a
-- company that keeps stock in the books.
--
-- 1. Goods not yet billed: the return uses up part of what its receipt still has open, exactly as a bill
--    does. It is stored in the same append-only history (0174) under a reason of
--    its own, so the one locked read of what is open (0176), a bill's review and
--    its commit check (0181) and the reversal guard (0175) already count it.
-- 2. The goods leave at the cents their receipt line was booked with: cents due
--    for everything back so far, less the cents already back (0231). The last
--    part takes the rest. Never the average, never a stated cost.
--    Goods already billed: nothing is open any more. The return leaves a debit on
--    the clearing account, which only the supplier's credit clears
--    (stock_return_credits_due). The bill can then no longer be voided.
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

-- A bill whose goods went back stays: voiding it would open the whole receipt
-- for billing again, goods included that are no longer here.
CREATE FUNCTION north_star_internal.bill_goods_returned() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.stock_return_credits_due d
      ON (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id,d.bill_claim_id)=
         (s.tenant_id,s.environment_id,s.company_id,s.movement_id,s.claim_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.settlement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of))
    THEN RAISE EXCEPTION 'billClaim.goodsReturned'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER bill_goods_returned BEFORE INSERT ON platform.bill_clearing_settlements
  FOR EACH ROW WHEN (NEW.reversal_of IS NOT NULL) EXECUTE FUNCTION north_star_internal.bill_goods_returned();

-- Every movement that went back out of a receipt, with its share of it.
CREATE FUNCTION north_star_internal.stock_sent_back(c uuid) RETURNS TABLE(movement_id uuid,receipt_movement uuid,
  transaction_id uuid,claim_id uuid,quantity numeric,clearing_minor bigint,billed boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.movement_id,d.receipt_movement_id,d.transaction_id,d.claim_id,d.quantity,d.amount_minor,true
    FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
  UNION ALL
  SELECT m.movement_id,s.movement_id,m.transaction_id,s.claim_id,s.quantity,s.clearing_minor,false
    FROM platform.bill_clearing_claims h
    JOIN platform.bill_clearing_settlements s USING(tenant_id,environment_id,company_id,claim_id)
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

-- Value, book and settle goods sent back. The facts are already stored; each
-- names the receipt movement it goes back out of. Lock order as a bill and a
-- reversal: the receipts' clearing rows ascending (0176), then closed-through.
CREATE FUNCTION north_star_internal.stock_books_send_back(r uuid,c uuid,tx uuid,g uuid,instant timestamptz,revision bigint) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; receipts uuid[]; legs jsonb; prov jsonb;
  total bigint; ids uuid[]; entry uuid; digest text; claim uuid; billed uuid[]; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- An older snapshot would sum without the return or bill it waited for.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  -- Each line goes back out of one booked receipt line, once, unchanged but for
  -- its quantity, by another action than the one that received it.
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (o.effect IS DISTINCT FROM m.effect
        OR o.reversal_of_movement_id IS NOT NULL OR o.disposition<>'complete' OR m.quantity_delta>=0 OR o.operation_id=m.operation_id
        OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id)))
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      GROUP BY m.reversal_of_movement_id HAVING count(*)>1)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    JOIN platform.stock_accounting_outcomes y ON (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=(t,e,c,o.transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND y.disposition='held' AND NOT EXISTS (
      SELECT FROM platform.stock_accounting_releases x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,o.transaction_id)))
    THEN RAISE EXCEPTION 'stockAccounting.returnHeld'; END IF;
  SELECT min(k.currency),array_agg(q.movement_id) FILTER (WHERE q.movement_id IS NOT NULL) INTO cur,receipts
    FROM platform.inventory_movement_facts m
    JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.reversal_of_movement_id)
    LEFT JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  -- A line received free has nothing to clear; its quantity is still bounded below.
  -- A bill takes all that is open on a line (0181), so a line is billed whole or
  -- not at all. What goes back of a billed line waits for the supplier's credit.
  IF receipts IS NOT NULL THEN
    SELECT array_agg(o.movement_id) FILTER (WHERE o.open_quantity=0) INTO billed
      FROM north_star_internal.bill_lock_receipts(c,cur,receipts) o; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND o.quantity_delta+(
      SELECT sum(back.quantity_delta) FROM platform.inventory_movement_facts back
        WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,o.movement_id))<0)
    THEN RAISE EXCEPTION 'stockAccounting.returnExceeds'; END IF;
  -- An approved plan already stored its cost (inventory_finish_document): it must
  -- be exactly this one. Otherwise it is stored here.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) THEN
    IF EXISTS (WITH due AS (
  SELECT m.movement_id,k.currency,k.minor_scale,
    -north_star_internal.stock_part_minor(k.minor_delta,o.quantity_delta,before.quantity,-m.quantity_delta) AS cents,
    north_star_internal.stock_rational_of(m.quantity_delta) AS covered,k.unit_cost,
    (SELECT jsonb_build_object('n',(-(v->>'n')::numeric)::text,'d',v->'d')
      FROM north_star_internal.stock_rational_part(k.value_delta,-m.quantity_delta,o.quantity_delta) v) AS value
    FROM platform.inventory_movement_facts m
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,o.movement_id)
    CROSS JOIN LATERAL (SELECT coalesce(-sum(x.quantity_delta),0) AS quantity FROM platform.inventory_movement_facts x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.reversal_of_movement_id)=(t,e,c,o.movement_id) AND x.transaction_id<>tx) before
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
    ) SELECT FROM due FULL JOIN (SELECT k.* FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
          USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) k USING (movement_id,currency)
      WHERE (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta) IS DISTINCT FROM
        (due.minor_scale,due.cents,due.covered,due.unit_cost,due.value))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,
      -north_star_internal.stock_part_minor(k.minor_delta,o.quantity_delta,before.quantity,-m.quantity_delta),
      north_star_internal.stock_rational_of(m.quantity_delta),k.unit_cost,
      (SELECT jsonb_build_object('n',(-(v->>'n')::numeric)::text,'d',v->'d')
        FROM north_star_internal.stock_rational_part(k.value_delta,-m.quantity_delta,o.quantity_delta) v)
      FROM platform.inventory_movement_facts m
      JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,o.movement_id)
      CROSS JOIN LATERAL (SELECT coalesce(-sum(x.quantity_delta),0) AS quantity FROM platform.inventory_movement_facts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.reversal_of_movement_id)=(t,e,c,o.movement_id) AND x.transaction_id<>tx) before
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx); END IF;
  -- The goods still here keep a value that is nothing at zero units and never
  -- less than nothing: part of this receipt may have been sold at an average.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
      USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,k.currency)=(t,e,c,cur)
      AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
    GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0
      OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))
    THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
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
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode','stock.supplierReturn');
  IF total<>0 THEN
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,n) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,q.clearing_account_id)
      CROSS JOIN LATERAL (VALUES (1,jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side','C','amount',(-k.minor_delta)::bigint)),
        (2,jsonb_build_object('accountId',q.clearing_account_id,'roleId',a.kind_role_id,'side','D','amount',(-k.minor_delta)::bigint))) v(n,leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
    IF legs IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(legs) l JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,(l->>'accountId')::uuid) WHERE NOT a.active)
      THEN RAISE EXCEPTION 'stockAccounting.returnAccount'; END IF;
    digest:=north_star_internal.ledger_entry_digest(c,'posting',cur,north_star_internal.ledger_business_day(c,instant),legs,prov);
    INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
      VALUES(t,e,c,tx,r,NULL,digest);
    entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',
      to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,legs,prov,NULL); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN total=0 THEN 'zeroValue' ELSE 'posted' END,cur,total,entry,ids);
  IF receipts IS NOT NULL THEN
    -- All of an unbilled line's rest, or part of it: never past what is open.
    IF EXISTS (SELECT FROM north_star_internal.bill_lock_receipts(c,cur,receipts) o JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.reversal_of_movement_id)=(t,e,c,tx,o.movement_id)
        WHERE o.open_quantity>0 AND -m.quantity_delta>o.open_quantity)
      THEN RAISE EXCEPTION 'stockAccounting.returnExceeds'; END IF;
    INSERT INTO platform.bill_clearing_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
      SELECT DISTINCT t,e,c,m.source_entity_id,m.source_record_id,'stock.return',g,r,coalesce(digest,encode(sha256(convert_to(prov::text,'UTF8')),'hex'))
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      RETURNING claim_id INTO STRICT claim;
    INSERT INTO platform.bill_clearing_settlements(tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
        quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      SELECT t,e,c,claim,m.reversal_of_movement_id,m.source_line_id,cur,-m.quantity_delta,-k.minor_delta,-k.minor_delta,0,0
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND m.reversal_of_movement_id=ANY(receipts)
          AND m.reversal_of_movement_id<>ALL(coalesce(billed,'{}'))
        ORDER BY m.source_line_id;
    INSERT INTO platform.stock_return_credits_due(tenant_id,environment_id,company_id,movement_id,transaction_id,claim_id,
        receipt_movement_id,bill_claim_id,source_line_entity_id,source_line_id,clearing_account_id,currency_code,quantity,amount_minor)
      SELECT t,e,c,m.movement_id,tx,claim,m.reversal_of_movement_id,bill.claim_id,m.source_line_entity_id,m.source_line_id,
          q.clearing_account_id,cur,-m.quantity_delta,-k.minor_delta
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
        LEFT JOIN LATERAL (SELECT min(s.claim_id::text)::uuid AS claim_id FROM platform.bill_clearing_settlements s
            JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id,h.reason_code)=(t,e,c,m.reversal_of_movement_id,'openItem.issue')
            AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
              WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,c,s.settlement_id))) bill ON true
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND m.reversal_of_movement_id=ANY(billed)
        ORDER BY m.source_line_id; END IF; END $$;

-- The receipt route decides which of the two a confirmed document is. The mark
-- is written by the attesting server from the document's own kind.
ALTER FUNCTION north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb) RENAME TO stock_books_receive_whole;
CREATE FUNCTION north_star_internal.stock_books_receive(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF a.reviewed->'sendBack' IS DISTINCT FROM 'true'::jsonb THEN
    PERFORM north_star_internal.stock_books_receive_whole(a,tx,costs); RETURN; END IF;
  PERFORM north_star_internal.stock_books_send_back(a.release_id,a.company_id,tx,a.grant_id,
    (a.reviewed->>'effectiveAt')::timestamptz,(a.reviewed->>'revision')::bigint+1); END $$;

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
  WITH returned AS MATERIALIZED (
    SELECT o.entry_id,q.clearing_account_id AS account_id,o.currency_code,-sum(s.clearing_minor) AS credit_minor
    FROM north_star_internal.stock_sent_back(company) s
    JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,s.transaction_id)
    JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=
      (o.tenant_id,o.environment_id,o.company_id,s.receipt_movement)
    WHERE o.entry_id IS NOT NULL GROUP BY 1,2,3
  ), k AS MATERIALIZED (SELECT * FROM north_star_internal.bill_clearing_line_links_v2(company))
  SELECT k.account_id,k.currency_code,k.entry_id,k.line_number,k.entry_kind,k.credit_minor,
    CASE WHEN EXISTS (SELECT FROM returned f WHERE (f.entry_id,f.account_id,f.currency_code)=(k.entry_id,k.account_id,k.currency_code)
        AND f.credit_minor=(SELECT sum(o.credit_minor) FROM k o
          WHERE (o.entry_id,o.account_id,o.currency_code)=(k.entry_id,k.account_id,k.currency_code)))
      THEN k.links||'returned'::text ELSE k.links END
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
      ON (back.claim_id,back.receipt_movement)=(s.claim_id,s.movement_id)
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
  -- What went back of one receipt line is worth its share of the line's cents.
  unshared_receipts AS (SELECT s.receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts r ON r.movement_id=s.receipt_movement
    GROUP BY s.receipt_movement,r.minor,r.quantity_delta HAVING -sum(f.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(r.minor,r.quantity_delta,0,-sum(f.quantity_delta))),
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
    -- Goods sent back: credit the stock account, debit the clearing account their
    -- receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=s.receipt_movement)
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,f.reverses)
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset','C',-f.minor)
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,'D',-f.minor))))),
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
  north_star_internal.bill_goods_returned(),north_star_internal.stock_books_send_back(uuid,uuid,uuid,uuid,timestamptz,bigint),
  north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb),
  north_star_internal.bill_clearing_line_links(uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
